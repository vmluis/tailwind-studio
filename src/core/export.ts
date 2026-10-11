/**
 * Export pipeline — generates a real static website from a project.
 *
 * Steps:
 *  1. Serialize each non-hidden page (ids stripped).
 *  2. Collect referenced local assets and inline them from the project dir.
 *  3. Compile Tailwind CSS with the project's entry stylesheet/theme.
 *  4. Compose the HTML documents.
 *  5. Write every file atomically through the native command layer.
 *  6. Verify the output directory contents.
 */

import { buildDocument, tailwindEntryCss } from "./buildDoc";
import { serializeBodyContent } from "./serialize";
import { walkTree, type EditorNode, type Project } from "./types";
import { compileTailwindCss } from "./compile";
import { invoke } from "@tauri-apps/api/core";

export interface ExportOptions {
  destDir: string;
  minifyCss: boolean;
  minifyHtml: boolean;
  /** Copy only assets that are referenced. */
  skipUnusedAssets: boolean;
}

export interface ExportReport {
  files: string[];
  warnings: string[];
  totalBytes: number;
  cssClasses: number;
}

export interface ExportDeps {
  /** Reads a project asset as a base64 data URL. */
  readAsset: (projectDir: string, name: string) => Promise<string>;
  /** Writes files through the native layer. */
  writeFiles: (destDir: string, files: ExportFileInput[]) => Promise<{ written: string[]; total_bytes: number }>;
  /** Lists the output directory (verification). */
  listDir: (dir: string) => Promise<string[]>;
}

export interface ExportFileInput {
  path: string;
  data_base64: string;
}

/** Attributes that may reference a project asset. */
const ASSET_ATTRS = ["src", "href", "poster", "srcset"];

/** Finds referenced asset file names inside a page tree. */
export function findReferencedAssets(root: EditorNode, assetNames: Set<string>): Set<string> {
  const used = new Set<string>();
  walkTree(root, (node) => {
    for (const attrName of ASSET_ATTRS) {
      const value = node.attrs[attrName];
      if (!value) continue;
      for (const name of value.split(/[\s,]+/)) {
        const clean = name.split("?")[0]!.trim();
        if (assetNames.has(clean)) used.add(clean);
      }
    }
  });
  return used;
}

/** @font-face url() references inside CSS text. */
export function findAssetsInCss(css: string, assetNames: Set<string>): Set<string> {
  const used = new Set<string>();
  const re = /url\((['"]?)([^)'"]+)\1\)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(css)) !== null) {
    const clean = (m[2] ?? "").split("?")[0]!.trim();
    if (assetNames.has(clean)) used.add(clean);
  }
  return used;
}

function base64FromDataUrl(dataUrl: string): string {
  const comma = dataUrl.indexOf(",");
  return comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl;
}

/** Minimal CSS minifier (safe: only removes comments/whitespace). */
export function minifyCss(css: string): string {
  return css
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\s*([{}:;,>~+])\s*/g, "$1")
    .replace(/\s+/g, " ")
    .replace(/;}/g, "}")
    .trim();
}

/** Minimal HTML minifier for export output. */
export function minifyHtml(html: string): string {
  return html
    // Collapse whitespace between tags.
    .replace(/>\s+</g, "><")
    .replace(/\s{2,}/g, " ")
    .trim();
}

export async function exportProject(
  project: Project,
  projectDir: string,
  options: ExportOptions,
  deps: ExportDeps,
): Promise<ExportReport> {
  const warnings: string[] = [];
  const files: ExportFileInput[] = [];

  const pages = project.pages.filter((p) => !p.hidden);
  if (pages.length === 0) throw new Error("All pages are hidden; nothing to export.");

  // 1. Serialize pages and gather assets.
  const assetNames = new Set(project.assets.map((a) => a.name));
  const usedAssets = new Set<string>();
  const serialized = pages.map((page) => {
    const body = serializeBodyContent(page.root);
    for (const name of findReferencedAssets(page.root, assetNames)) usedAssets.add(name);
    for (const name of findAssetsInCss(page.css, assetNames)) usedAssets.add(name);
    return { page, body };
  });
  for (const name of findAssetsInCss(project.globalCss, assetNames)) usedAssets.add(name);

  // 2. Inline page JS bodies we already hold; collect assets to copy.
  if (!options.skipUnusedAssets) {
    for (const a of project.assets) usedAssets.add(a.name);
  }
  for (const name of usedAssets) {
    if (!assetNames.has(name)) {
      warnings.push(`Referenced asset "${name}" was not found in the project.`);
    }
  }

  // 3. Compile Tailwind.
  const entry = tailwindEntryCss(project);
  const { css: compiled, warnings: compileWarnings } = await compileTailwindCss(
    serialized.map((s) => s.body),
    entry,
  );
  warnings.push(...compileWarnings);

  const cssParts: string[] = [compiled];
  if (project.globalCss.trim()) cssParts.push(project.globalCss);
  for (const { page } of serialized) {
    if (page.css.trim()) {
      cssParts.push(`/* page: ${page.name} */\n${page.css}`);
    }
  }
  let mainCss = cssParts.join("\n\n");
  if (options.minifyCss) mainCss = minifyCss(mainCss);
  files.push({ path: "assets/main.css", data_base64: base64FromDataUrl(bytesToBase64(mainCss)) });

  // 4. HTML documents.
  const usedFileNames = new Set<string>();
  for (const { page, body } of serialized) {
    const isHome = page.id === project.homepageId;
    const html = buildDocument({
      project,
      page,
      context: "export",
      bodyHtml: options.minifyHtml ? minifyHtml(body) : body,
      cssHref: "assets/main.css",
      runScripts: false, // scripts referenced below as files
    });
    const doc = html.replace(
      "</body>",
      `${globalAndPageScripts(project, page.id)}\n</body>`,
    );
    let fileName = isHome && !pages.some((p) => p.fileName === "index.html" && p.id !== page.id) ? "index.html" : page.fileName;
    if (usedFileNames.has(fileName)) {
      const base = fileName.replace(/\.html$/, "");
      fileName = `${base}-${page.id.slice(-4)}.html`;
      warnings.push(`Two pages share the file name "${page.fileName}"; exported the second as "${fileName}". Rename pages to avoid this.`);
    }
    usedFileNames.add(fileName);
    files.push({
      path: fileName,
      data_base64: base64FromDataUrl(bytesToBase64(doc)),
    });
  }

  // 4b. Global JavaScript file.
  if (project.globalJs.trim()) {
    files.push({ path: "assets/app.js", data_base64: base64FromDataUrl(bytesToBase64(project.globalJs)) });
  }

  // 5. Assets.
  for (const name of usedAssets) {
    if (!assetNames.has(name)) continue;
    const dataUrl = await deps.readAsset(projectDir, name);
    files.push({ path: `assets/${name}`, data_base64: base64FromDataUrl(dataUrl) });
  }

  // 6. Write + verify.
  const result = await deps.writeFiles(options.destDir, files);
  const listing = await deps.listDir(options.destDir).catch(() => []);
  if (listing.length > 0) {
    const htmlExpected = serialized.length;
    const htmlFound = listing.filter((f) => f.endsWith(".html")).length;
    if (htmlFound < htmlExpected) {
      warnings.push(`Verification: expected ${htmlExpected} HTML files but found ${htmlFound}.`);
    }
  }

  const cssClasses = (mainCss.match(/\.[a-zA-Z][\w-]*/g) ?? []).length;
  return { files: result.written, warnings, totalBytes: result.total_bytes, cssClasses };
}

/** Global JS as an external file + page JS inline at the end of body. */
function globalAndPageScripts(project: Project, pageId: string): string {
  const parts: string[] = [];
  if (project.globalJs.trim()) {
    parts.push(`<script src="assets/app.js" defer></script>`);
  }
  const page = project.pages.find((p) => p.id === pageId);
  if (page?.js.trim()) {
    parts.push(`<script defer>\n${page.js}\n</script>`);
  }
  return parts.join("\n");
}

/** Bytes → base64 (unicode-safe). */
export function bytesToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(binary);
}

export const exportInvoke = {
  writeFiles: (destDir: string, files: ExportFileInput[]) =>
    invoke<{ written: string[]; total_bytes: number }>("write_export_files", { destDir, files }),
  listDir: (dir: string) => invoke<string[]>("read_dir_entries", { dir }),
};
