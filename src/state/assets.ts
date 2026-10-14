/**
 * Asset data-URL service — loads project assets as data URLs for the canvas.
 * Values are cached; load failures degrade to the original reference.
 */

import { invoke } from "@tauri-apps/api/core";
import { walkTree, type EditorNode, type Project } from "../core/types";

const cache = new Map<string, string>();
const inflight = new Map<string, Promise<string>>();

export function getAssetDataUrl(projectDir: string, name: string): Promise<string> {
  const key = `${projectDir}::${name}`;
  const cached = cache.get(key);
  if (cached) return Promise.resolve(cached);
  const pending = inflight.get(key);
  if (pending) return pending;
  const promise = invoke<string>("read_asset_data_url", { projectDir, fileName: name })
    .then((url) => {
      cache.set(key, url);
      inflight.delete(key);
      return url;
    })
    .catch(() => {
      inflight.delete(key);
      return "";
    });
  inflight.set(key, promise);
  return promise;
}

/** Drops cached entries for a renamed/updated asset. */
export function invalidateAsset(projectDir: string, name: string): void {
  const key = `${projectDir}::${name}`;
  cache.delete(key);
  inflight.delete(key);
}

/** Synchronous cache lookup for previews (returns null when not cached). */
export function getAssetDataUrlCached(projectDir: string, name: string): string | null {
  return cache.get(`${projectDir}::${name}`) ?? null;
}

/** All asset names referenced by the project. */
export function referencedAssetNames(project: Project): string[] {
  const names = new Set<string>();
  const assetNames = new Set(project.assets.map((a) => a.name));
  const scanValue = (value: string): void => {
    for (const piece of value.split(/[\s,]+/)) {
      const clean = piece.split("?")[0]!.split("#")[0]!.trim();
      if (assetNames.has(clean)) names.add(clean);
    }
  };
  const scanUrls = (value: string): void => {
    // Referencias dentro de url(...) (estilos en línea y clases bg-[url(...)]).
    for (const m of value.matchAll(/url\(([^)]+)\)/g)) {
      const inner = (m[1] ?? "").replace(/^['"]|['"]$/g, "").split("?")[0]!;
      if (assetNames.has(inner)) names.add(inner);
    }
  };
  for (const page of project.pages) {
    walkTree(page.root, (node: EditorNode) => {
      for (const attr of ["src", "href", "poster", "srcset"]) {
        const value = node.attrs[attr];
        if (value) scanValue(value);
      }
      const style = node.attrs["style"];
      if (style) scanUrls(style);
      for (const cls of node.classes) scanUrls(cls);
    });
  }
  return [...names];
}

/**
 * Replaces project asset references in serialized HTML with data URLs so the
 * canvas iframe (srcdoc) can render local images/fonts without a server.
 */
export function inlineAssetUrls(html: string, project: Project, projectDir: string | null): string {
  if (!projectDir) return html;
  let out = html;
  for (const asset of project.assets) {
    if (!out.includes(asset.name)) continue;
    const url = cache.get(`${projectDir}::${asset.name}`);
    if (!url) continue;
    const escaped = escapeRegExp(asset.name);
    // src/href/poster="name"
    out = out.replace(
      new RegExp(`((?:src|href|poster)="${escaped}(?:\\?[^"]*)?")`, "g"),
      (_m, g1: string) => g1.replace(asset.name, url),
    );
    // srcset="name 1x, ..."
    out = out.replace(new RegExp(`(\\b)${escaped}(\\s|,|")`, "g"), `$1${url}$2`);
    // url(name): estilos en línea y clases arbitrarias (bg-[url(name)]).
    out = out.replace(new RegExp(`url\\(${escaped}(?:\\?[^)]*)?\\)`, "g"), `url(${url})`);
  }
  return out;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Preloads referenced assets; resolves when settled. */
export async function preloadAssets(project: Project, projectDir: string | null): Promise<void> {
  if (!projectDir) return;
  const names = referencedAssetNames(project);
  await Promise.all(
    names
      .filter((n) => !cache.has(`${projectDir}::${n}`))
      .map((n) => getAssetDataUrl(projectDir, n).catch(() => "")),
  );
}

export function assetThumb(projectDir: string | null, name: string, kind: string): string {
  if (kind === "image" || kind === "svg") {
    return cache.get(`${projectDir}::${name}`) ?? placeholderSvg(name);
  }
  return placeholderSvg(name, kind);
}

function placeholderSvg(name: string, kind = "file"): string {
  const label = kind.length > 4 ? kind : name.split(".").pop() ?? "file";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><rect width="96" height="96" rx="12" fill="#27272a"/><text x="48" y="54" font-family="sans-serif" font-size="14" fill="#a1a1aa" text-anchor="middle">${escapeXml(label)}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

function escapeXml(value: string): string {
  return value.replace(/[<>&'"]/g, (c) => `&#${c.charCodeAt(0)};`);
}
