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
import { SCROLL_ANIMATION_SCRIPT } from "./animations";

/**
 * Cliente de recarga en vivo para las previsualizaciones del navegador.
 *
 * Al detectar una versión nueva NO basta con `location.reload()`: el navegador
 * puede servir el HTML desde su caché heurística (las entradas antiguas se
 * guardaron sin cabeceras anti-caché), y el usuario vería la misma página.
 * Reemplazamos el documento con una copia recién descargada (`no-store`), lo
 * que garantiza HTML, CSS y JS nuevos. Los assets Además llevan `?v=<build>`
 * en cada rebuild (ver exportProject/cacheBust).
 */
export const LIVE_RELOAD_SCRIPT = `(function () {
  var last = null;
  function reloadFresh() {
    fetch(location.href, { cache: 'no-store' })
      .then(function (r) { return r.text(); })
      .then(function (html) {
        document.open();
        document.write(html);
        document.close();
      })
      .catch(function () { location.reload(); });
  }
  function check() {
    fetch('/__version', { cache: 'no-store' })
      .then(function (r) { return r.text(); })
      .then(function (v) {
        if (last === null) { last = v; return; }
        if (v !== last) { last = v; reloadFresh(); }
      })
      .catch(function () { /* server restarting */ });
  }
  setInterval(check, 700);
})();`;
import { isElementNode } from "./types";

/** True when any element in the tree carries a scroll animation attribute. */
function hasScrollAnimation(root: EditorNode): boolean {
  let found = false;
  walkTree(root, (n) => {
    if (!found && isElementNode(n) && n.attrs["data-tw-scroll-anim"]) found = true;
  });
  return found;
}
import { invoke } from "@tauri-apps/api/core";

export interface ExportOptions {
  destDir: string;
  minifyCss: boolean;
  minifyHtml: boolean;
  /** Copy only assets that are referenced. */
  skipUnusedAssets: boolean;
  /** Wrap labelled elements in <!-- Start: X --> comments. */
  exportLabels: boolean;
  /** Prefix resource URLs with "/" (root-absolute paths). */
  absolutePaths: boolean;
  /** Base URL used for sitemap.xml and robots.txt generation. */
  websiteUrl: string;
  /** Inject the live-reload script (preview builds only). */
  liveReload?: boolean;
  /**
   * Aplica `class="dark"` al <html> del documento generado. Lo usan las
   * previsualizaciones para reflejar el modo de la app; la exportación normal
   * no lo pone (el sitio decide su propio modo oscuro).
   */
  dark?: boolean;
  /**
   * Fondo de página oscuro (`dark:bg-gray-950` en `<html>`/`<body>`). Lo usa
   * la previsualización para que el modo oscuro se vea completo; la
   * exportación normal NUNCA lo añade (el sitio decide su fondo).
   */
  darkBackground?: boolean;
  /**
   * Sufijo anti-caché para los assets del preview (`?v=…`). Cada rebuild usa
   * uno distinto, de modo que el navegador NO pueda reutilizar el CSS/JS
   * anterior aunque los haya cacheado (las cabeceras no-store no invalidan
   * entradas ya almacenadas por sesiones previas).
   */
  cacheBust?: string;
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
  const scanUrls = (value: string): void => {
    // url(name) en estilos en línea y clases arbitrarias (bg-[url(name)]).
    for (const m of value.matchAll(/url\(([^)]+)\)/g)) {
      const clean = (m[1] ?? "").replace(/^['"]|['"]$/g, "").split("?")[0]!.trim();
      if (assetNames.has(clean)) used.add(clean);
    }
  };
  walkTree(root, (node) => {
    for (const attrName of ASSET_ATTRS) {
      const value = node.attrs[attrName];
      if (!value) continue;
      for (const name of value.split(/[\s,]+/)) {
        const clean = name.split("?")[0]!.trim();
        if (assetNames.has(clean)) used.add(clean);
      }
    }
    const style = node.attrs["style"];
    if (style) scanUrls(style);
    for (const cls of node.classes) scanUrls(cls);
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

/** Rewrites known asset references in serialized HTML to root-absolute. */
export function makePathsAbsolute(html: string, assetNames: string[]): string {
  let out = html;
  for (const name of assetNames) {
    out = out.replace(new RegExp(`((?:src|href|poster)=")${escapeRegExp(name)}`, "g"), `$1/${name}`);
    out = out.replace(new RegExp(`(srcset="[^"]*?)\\b${escapeRegExp(name)}`, "g"), `$1/${name}`);
    // url(name) en estilos en línea y clases arbitrarias (bg-[url(name)]).
    out = out.replace(new RegExp(`url\\(${escapeRegExp(name)}(?:\\?[^)]*)?\\)`, "g"), `url(/${name})`);
  }
  return out;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Wraps labelled nodes in export comments (<!-- Start: name -->). */
export function wrapLabels(root: EditorNode, body: string): string {
  const labels: { id: string; tag: string; label: string }[] = [];
  walkTree(root, (node) => {
    if (node.label && node.tag !== "body") labels.push({ id: node.id, tag: node.tag, label: node.label });
  });
  if (labels.length === 0) return body;
  let out = body;
  for (const l of labels) {
    const open = new RegExp(`(<${l.tag}\\b[^>]*data-tw-id="${l.id}"[^>]*>)`);
    out = out.replace(open, `<!-- Start: ${sanitizeCommentLabel(l.label)} -->$1<!-- End: ${sanitizeCommentLabel(l.label)} -->`);
  }
  return out;
}

/**
 * Sanitiza una etiqueta para su uso dentro de un comentario HTML. Las etiquetas
 * viajan en los ficheros .tws/.twcomp compartibles: una etiqueta que contenga
 * `-->` cerraría el comentario e inyectaría marcado en el sitio exportado.
 * Colapsar cualquier racha de 2+ guiones lo hace imposible.
 */
function sanitizeCommentLabel(label: string): string {
  return label
    .replace(/-{2,}/g, "-") // evita que la etiqueta cierre el comentario con `-->`
    .replace(/[<>]/g, ""); // jamás marcado dentro del comentario
}

function escapeXml(value: string): string {
  return value.replace(/[<>&'"]/g, (c) => `&#${c.charCodeAt(0)};`);
}

/**
 * Minimal CSS minifier (safe: only removes comments/whitespace).
 *
 * A plain-regex minifier corrupts values: `content: "a, b"` acabaría siendo
 * `content:"a,b"`. Este escáner respeta cadenas, comentarios y paréntesis
 * (`url(...)`, `calc(...)`, `@media (...)`), de modo que solo se comprime el
 * whitespace realmente insignificante.
 */
export function minifyCss(css: string): string {
  let out = "";
  let i = 0;
  const n = css.length;
  let parenDepth = 0;
  while (i < n) {
    const ch = css[i]!;
    // Comentarios: se eliminan (nunca aparecen dentro de cadenas parseadas).
    if (ch === "/" && css[i + 1] === "*") {
      const end = css.indexOf("*/", i + 2);
      i = end === -1 ? n : end + 2;
      continue;
    }
    // Cadenas: se copian literalmente.
    if (ch === '"' || ch === "'") {
      let j = i + 1;
      while (j < n) {
        if (css[j] === "\\") {
          j += 2;
          continue;
        }
        if (css[j] === ch) {
          j += 1;
          break;
        }
        j += 1;
      }
      out += css.slice(i, j);
      i = j;
      continue;
    }
    if (ch === "(") {
      parenDepth += 1;
      out += ch;
      i += 1;
      continue;
    }
    if (ch === ")") {
      parenDepth = Math.max(0, parenDepth - 1);
      out += ch;
      i += 1;
      continue;
    }
    if (parenDepth > 0) {
      // Dentro de paréntesis (url(), calc(), :is(...)): verbatim.
      out += ch;
      i += 1;
      continue;
    }
    if (/\s/.test(ch)) {
      let j = i;
      while (j < n && /\s/.test(css[j]!)) j += 1;
      const next = css[j];
      const prev = out[out.length - 1];
      const nextStructural = next !== undefined && "{}:;,>~+".includes(next);
      const prevStructural = prev !== undefined && "{}:;,>+".includes(prev);
      // Un espacio solo sobrevive cuando separa tokens significativos
      // (selectores descendentes, valores…); junto a llaves/puntuación se
      // elimina. El espacio sobrante tras una coma se colapsa a ninguno.
      if (next === ",") {
        // `a , b` → `a,b`: la coma ya aporta separación.
      } else if (!nextStructural && !prevStructural && prev !== "," && prev !== undefined) {
        out += " ";
      }
      i = j;
      continue;
    }
    if (ch === "}" && out.endsWith(";")) {
      // `;}` → `}`: el último punto y coma de un bloque es opcional.
      out = out.slice(0, -1);
    }
    out += ch;
    i += 1;
  }
  return out.trim();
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
  // La portada configurada puede estar oculta (o apuntar a una página que ya no
  // existe): en ese caso exportamos la primera visible como index.html y lo
  // comunicamos, en lugar de publicar un sitio sin página de inicio.
  const homeId = pages.some((p) => p.id === project.homepageId)
    ? project.homepageId
    : pages[0]!.id;
  if (homeId !== project.homepageId) {
    warnings.push(
      "The configured homepage is hidden or missing; the first visible page was exported as index.html.",
    );
  }

  // 1. Serialize pages and gather assets.
  const assetNames = new Set(project.assets.map((a) => a.name));
  const usedAssets = new Set<string>();
  const serialized = pages.map((page) => {
    let body = serializeBodyContent(page.root, { includeIds: options.exportLabels });
    if (options.absolutePaths) {
      body = makePathsAbsolute(body, project.assets.map((a) => a.name));
    }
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
    const isHome = page.id === homeId;
    // When labels are enabled, bodies carry ids for matching; strip them
    // again before writing (exports must never contain editor identifiers).
    const labelled = options.exportLabels
      ? wrapLabels(page.root, body).replace(/ data-tw-id="[^"]*"/g, "")
      : body;
    const html = buildDocument({
      project,
      page,
      context: "export",
      bodyHtml: options.minifyHtml ? minifyHtml(labelled) : labelled,
      // La previsualización refleja el modo de la app; la exportación normal
      // no lo pone (el sitio decide su propio modo oscuro).
      dark: options.dark === true,
      // Fondo oscuro de página: lo pide quien llama (exportación en oscuro o
      // preview); por defecto, solo los previews lo llevaban.
      darkBackground:
        options.darkBackground ?? (options.dark === true && options.liveReload === true),
      cssHref: options.cacheBust
        ? `${options.absolutePaths ? "/assets/main.css" : "assets/main.css"}?v=${options.cacheBust}`
        : options.absolutePaths
          ? "/assets/main.css"
          : "assets/main.css",
      runScripts: false, // scripts referenced below as files
    });
    const scrollScript = hasScrollAnimation(page.root)
      ? withCacheBust('<script src="assets/scroll-animations.js" defer></script>', options.cacheBust)
      : "";
    const reloadScript = options.liveReload
      ? withCacheBust('<script src="assets/live-reload.js" defer></script>', options.cacheBust)
      : "";
    const doc = html.replace(
      "</body>",
      `${withCacheBust(globalAndPageScripts(project, page.id, options.absolutePaths), options.cacheBust)}\n${scrollScript}\n${reloadScript}\n</body>`,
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

  // 5a. Scroll-animation runtime when any page uses on-scroll triggers.
  if (serialized.some((s) => hasScrollAnimation(s.page.root))) {
    files.push({
      path: "assets/scroll-animations.js",
      data_base64: base64FromDataUrl(bytesToBase64(SCROLL_ANIMATION_SCRIPT)),
    });
  }

  // 5b. sitemap.xml + robots.txt when a website URL is configured.
  const siteUrl = options.websiteUrl.trim().replace(/\/+$/, "");
  if (siteUrl !== "" && /^https?:\/\//.test(siteUrl)) {
    const base = new URL(siteUrl).origin + new URL(siteUrl).pathname.replace(/\/$/, "");
    const urls = pages.map((p) => {
      const isHome = p.id === homeId;
      return `  <url>\n    <loc>${escapeXml(`${base}/${isHome ? "" : p.fileName}`)}</loc>\n    <changefreq>weekly</changefreq>\n  </url>`;
    });
    const sitemap = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`;
    files.push({ path: "sitemap.xml", data_base64: base64FromDataUrl(bytesToBase64(sitemap)) });
    const robots = `User-agent: *\nAllow: /\nSitemap: ${escapeXml(`${base}/sitemap.xml`)}\n`;
    files.push({ path: "robots.txt", data_base64: base64FromDataUrl(bytesToBase64(robots)) });
  }

  // 5c. The live-reload client script (preview builds only).
  if (options.liveReload) {
    files.push({
      path: "assets/live-reload.js",
      data_base64: base64FromDataUrl(bytesToBase64(LIVE_RELOAD_SCRIPT)),
    });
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
function globalAndPageScripts(project: Project, pageId: string, absolute = false): string {
  const parts: string[] = [];
  const appJs = absolute ? "/assets/app.js" : "assets/app.js";
  if (project.globalJs.trim()) {
    parts.push(`<script src="${appJs}" defer></script>`);
  }
  const page = project.pages.find((p) => p.id === pageId);
  if (page?.js.trim()) {
    parts.push(`<script defer>\n${page.js}\n</script>`);
  }
  return parts.join("\n");
}

/** Añade `?v=…` a las URLs de assets dentro de un fragmento HTML. */
function withCacheBust(html: string, version: string | undefined): string {
  if (!version) return html;
  return html.replace(/((?:src|href)=")([^"]+)(")/g, `$1$2?v=${version}$3`);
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
