/**
 * Import pipeline — brings existing static HTML sites into a project.
 *
 * Two entry points:
 *  - importHtmlFiles: turn pasted/opened HTML files into pages (assets stay
 *    where they are; external URLs are preserved, local refs are reported).
 *  - importFromDirectory: read a folder tree, copy local assets into the
 *    project and rewrite references to the copied files.
 *
 * Unsupported markup is preserved (never discarded): head elements are kept
 * verbatim and unsupported body constructs become opaque nodes.
 */

import { parseHtml } from "./parse";
import { createPage, slugToFileName } from "./project";
import { walkTree, type EditorNode, type Project } from "./types";
import { invoke } from "@tauri-apps/api/core";

export interface HtmlFileInput {
  name: string;
  content: string;
}

export interface ImportedPageInfo {
  id: string;
  name: string;
  fileName: string;
  warnings: string[];
}

export interface ImportResult {
  pages: ImportedPageInfo[];
  unresolvedRefs: string[];
  copiedAssets: string[];
  warnings: string[];
}

const EXTERNAL_PREFIX = /^(https?:|data:|mailto:|tel:|ftp:|#|\/\/|javascript:)/i;

const ASSET_EXTENSIONS = /\.(png|jpe?g|gif|svg|webp|avif|ico|woff2?|ttf|otf|css|js|mjs|mp4|webm|pdf)$/i;

/** Collects local (project-relative) resource references from a page tree. */
export function findLocalRefs(root: EditorNode): string[] {
  const refs = new Set<string>();
  walkTree(root, (node) => {
    for (const name of ["src", "href", "poster"]) {
      const value = node.attrs[name];
      if (!value) continue;
      for (const piece of value.split(/[\s,]+/)) {
        const clean = piece.split("#")[0]!.split("?")[0]!.trim();
        if (clean === "" || EXTERNAL_PREFIX.test(clean)) continue;
        refs.add(clean);
      }
    }
  });
  return [...refs];
}

function isAssetRef(ref: string): boolean {
  return ASSET_EXTENSIONS.test(ref);
}

/** Builds project pages from raw HTML files. */
export function importHtmlFiles(files: HtmlFileInput[], project: Project): ImportResult {
  const result: ImportResult = { pages: [], unresolvedRefs: [], copiedAssets: [], warnings: [] };
  const homeName = files.find((f) => /index\.html?$/i.test(f.name)) ?? files[0];

  for (const file of files) {
    if (!file.content.trim()) {
      result.warnings.push(`Skipped empty file: ${file.name}`);
      continue;
    }
    const parsed = parseHtml(file.content);
    const isHome = file === homeName;
    const baseName = file.name.replace(/\.html?$/i, "");
    const page = createPage(
      baseName === "" ? "Page" : baseName,
      isHome ? "index.html" : slugToFileName(baseName),
    );
    page.root = parsed.root;
    page.headExtras = parsed.headExtras;
    page.meta.title = parsed.title || baseName;
    page.meta.description = parsed.description;

    // Local references that we cannot resolve stay as-is and are reported.
    for (const ref of findLocalRefs(page.root)) {
      if (!isAssetRef(ref)) continue;
      result.unresolvedRefs.push(`${file.name}: ${ref}`);
    }
    for (const extra of page.headExtras) {
      const m = extra.match(/(?:src|href)="([^"]+)"/i);
      if (m?.[1] && !EXTERNAL_PREFIX.test(m[1]) && isAssetRef(m[1])) {
        result.unresolvedRefs.push(`${file.name}: ${m[1]}`);
      }
    }

    result.pages.push({ id: page.id, name: page.name, fileName: page.fileName, warnings: parsed.warnings });
    project.pages.push(page);
    if (project.homepageId === null) project.homepageId = page.id;
  }

  if (result.pages.length > 0) {
    const home = result.pages.find((p) => p.fileName === "index.html");
    project.homepageId = home?.id ?? result.pages[0]!.id;
  }
  return result;
}

export interface ImportDeps {
  /** Lists files in a directory (names only, top level). */
  readDir: (dir: string) => Promise<string[]>;
  /** Reads a text file. */
  readTextFile: (path: string) => Promise<string>;
  /** Copies a file into the project assets dir; returns the asset file name. */
  importAsset: (srcPath: string, destDir: string) => Promise<string>;
}

const MAX_DEPTH = 5;

/** Rewrites local references in a tree to point at copied asset files. */
function rewriteRefs(root: EditorNode, rewrite: (ref: string) => string | null): void {
  walkTree(root, (node) => {
    for (const name of ["src", "href", "poster", "srcset"]) {
      const value = node.attrs[name];
      if (!value) continue;
      const replaced = value
        .split(/[\s,]+/)
        .map((piece) => {
          const clean = piece.split("?")[0]!.split("#")[0]!.trim();
          const mapped = rewrite(clean);
          if (mapped === null) return piece;
          const suffix = piece.slice(clean.length);
          return mapped + suffix;
        })
        .join(name === "srcset" ? ", " : " ");
      node.attrs[name] = replaced;
    }
  });
}

/**
 * Imports a directory tree: HTML files become pages, referenced local assets
 * are copied into the project and references are rewritten.
 */
export async function importFromDirectory(
  dirPath: string,
  project: Project,
  deps: ImportDeps,
): Promise<ImportResult> {
  const result: ImportResult = { pages: [], unresolvedRefs: [], copiedAssets: [], warnings: [] };
  const root = dirPath.replace(/\/+$/, "");

  // 1. Discover HTML files (bounded depth).
  const htmlFiles: { path: string; name: string }[] = [];
  const scan = async (dir: string, depth: number): Promise<void> => {
    if (depth > MAX_DEPTH) return;
    let entries: string[];
    try {
      entries = await deps.readDir(dir);
    } catch {
      result.warnings.push(`Could not read directory: ${dir}`);
      return;
    }
    for (const entry of entries) {
      if (entry.startsWith(".")) continue;
      const full = `${dir}/${entry}`;
      try {
        await deps.readDir(full);
        await scan(full, depth + 1); // succeeded → directory
        continue;
      } catch {
        // Not a directory → treat as a file below.
      }
      if (/\.html?$/i.test(entry)) htmlFiles.push({ path: full, name: entry });
    }
  };
  await scan(root, 0);

  if (htmlFiles.length === 0) {
    throw new Error("No HTML files found in the selected folder.");
  }

  // 2. Read + parse each HTML file.
  const refToNewName = new Map<string, string>();
  const copyRef = async (ref: string): Promise<string | null> => {
    const clean = ref.split("?")[0]!.split("#")[0]!.trim();
    if (clean === "" || EXTERNAL_PREFIX.test(clean) || !isAssetRef(clean)) return null;
    const existing = refToNewName.get(clean);
    if (existing !== undefined) return existing;
    try {
      const newName = await deps.importAsset(`${root}/${clean}`, `${root}/assets`);
      refToNewName.set(clean, newName);
      result.copiedAssets.push(newName);
      project.assets.push({
        id: `asset_${newName}_${Math.random().toString(36).slice(2, 7)}`,
        name: newName,
        kind: kindForFile(newName),
      });
      return newName;
    } catch {
      result.unresolvedRefs.push(clean);
      return null;
    }
  };

  const rewriteWithMap = (ref: string): string | null => {
    const clean = ref.split("?")[0]!.split("#")[0]!.trim();
    return refToNewName.get(clean) ?? null;
  };

  const parsedPages: { name: string; content: string }[] = [];
  for (const file of htmlFiles) {
    try {
      parsedPages.push({ name: file.name, content: await deps.readTextFile(file.path) });
    } catch {
      result.warnings.push(`Could not read ${file.name}; skipped.`);
    }
  }

  const homeName = parsedPages.find((f) => /index\.html?$/i.test(f.name)) ?? parsedPages[0];
  for (const file of parsedPages) {
    const parsed = parseHtml(file.content);
    const isHome = file === homeName;
    const baseName = file.name.replace(/\.html?$/i, "");
    const page = createPage(baseName || "Page", isHome ? "index.html" : slugToFileName(baseName));
    page.root = parsed.root;
    page.headExtras = parsed.headExtras;
    page.meta.title = parsed.title || baseName;
    page.meta.description = parsed.description;

    // Copy referenced local assets, then rewrite references in one pass.
    for (const ref of findLocalRefs(page.root)) await copyRef(ref);
    rewriteRefs(page.root, rewriteWithMap);

    page.headExtras = await Promise.all(
      page.headExtras.map(async (extra) => {
        const m = extra.match(/(src|href)="([^"]+)"/i);
        if (!m) return extra;
        const mapped = await copyRef(m[2]!);
        return mapped ? extra.replace(m[2]!, mapped) : extra;
      }),
    );

    result.pages.push({ id: page.id, name: page.name, fileName: page.fileName, warnings: parsed.warnings });
    project.pages.push(page);
  }

  const home = result.pages.find((p) => p.fileName === "index.html");
  project.homepageId = home?.id ?? result.pages[0]!.id;
  return result;
}

function kindForFile(name: string): "image" | "font" | "svg" | "video" | "other" {
  if (/\.svg$/i.test(name)) return "svg";
  if (/\.(woff2?|ttf|otf)$/i.test(name)) return "font";
  if (/\.(mp4|webm)$/i.test(name)) return "video";
  if (/\.(png|jpe?g|gif|webp|avif|ico)$/i.test(name)) return "image";
  return "other";
}

export const importInvoke = {
  readDir: (dir: string) => invoke<string[]>("read_dir_entries", { dir }),
  importAsset: (srcPath: string, destDir: string) => invoke<string>("import_asset", { srcPath, destDir }),
};
