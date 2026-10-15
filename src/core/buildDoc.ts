/**
 * Builds full HTML documents from a project/page for three contexts:
 *  - canvas: the editable iframe (ids + editor script injected)
 *  - preview: production-like preview (no editor chrome, tailwind runtime)
 *  - export: the final static site (links the compiled CSS file)
 */

import { buildThemeCss, buildSafelistCss, googleFontsHref } from "./project";
import type { EditorPage, Project } from "./types";
import { escapeHtmlAttr, escapeHtmlText } from "./serialize";

export type DocContext = "canvas" | "preview" | "export";

export interface BuildDocOptions {
  project: Project;
  page: EditorPage;
  context: DocContext;
  /** Serialized body HTML (with or without data-tw-id attributes). */
  bodyHtml: string;
  /** Blob URL with the combined global+page JavaScript (preview mode). */
  pageJsBlobUrl?: string;
  /** Compiled stylesheet href for export (e.g. "assets/main.css"). */
  cssHref?: string;
  /** Extra CSS inlined for canvas/preview (global + page CSS). */
  inlineCss?: string;
  /** True when the preview/canvas shows dark appearance. */
  dark?: boolean;
  /** Dark page background for preview documents (never final exports). */
  darkBackground?: boolean;
  /** Suppress page JS execution (canvas default). */
  runScripts?: boolean;
  /** Base href for previews inside an exported directory. */
  baseHref?: string;
}

/** The Tailwind entry CSS for a project (v4 style, with the dark variant). */
export function tailwindEntryCss(project: Project): string {
  const theme = buildThemeCss(project);
  const safelist = buildSafelistCss(project);
  const base = project.settings.inputCss.trim() || "@import \"tailwindcss\";";
  const darkVariant = '@custom-variant dark (&:where(.dark, .dark *));';
  return [base, theme, safelist, darkVariant].filter((s) => s.length > 0).join("\n");
}

export function buildDocument(opts: BuildDocOptions): string {
  const { project, page, context, bodyHtml } = opts;
  const headParts: string[] = [];
  headParts.push('<meta charset="UTF-8">');
  headParts.push('<meta name="viewport" content="width=device-width, initial-scale=1.0">');
  headParts.push(`<title>${escapeHtmlText(page.meta.title || page.name)}</title>`);
  if (page.meta.description) {
    headParts.push(`<meta name="description" content="${escapeHtmlAttr(page.meta.description)}">`);
  }
  // Fonts
  for (const href of googleFontsHref(project.settings.googleFonts)) {
    headParts.push(`<link rel="preconnect" href="https://fonts.googleapis.com">`);
    headParts.push(`<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>`);
    headParts.push(`<link rel="stylesheet" href="${escapeHtmlAttr(href)}">`);
  }

  // Stylesheets
  if (context === "export" && opts.cssHref) {
    headParts.push(`<link rel="stylesheet" href="${escapeHtmlAttr(opts.cssHref)}">`);
  } else if (context !== "export") {
    headParts.push(
      `<style type="text/tailwindcss">\n${tailwindEntryCss(project)}\n</style>`,
    );
    if (opts.inlineCss) {
      headParts.push(`<style>\n${opts.inlineCss}\n</style>`);
    }
  }

  // Preserved head extras (external styles, icons, meta…)
  for (const extra of page.headExtras) {
    headParts.push(extra);
  }

  const htmlAttrs = [
    `lang="${escapeHtmlAttr(page.meta.lang || "en")}"`,
  ];
  if (opts.dark) {
    // En el documento de edición y en los previews el fondo oscuro va también
    // en <html> para cubrir el viewport cuando la página no llena la ventana;
    // la exportación normal no añade nada (el sitio decide su propio modo).
    if (opts.context === "export" && !opts.darkBackground) htmlAttrs.push('class="dark"');
    else htmlAttrs.push('class="dark dark:bg-gray-950"');
  }

  const baseTag = opts.baseHref ? `<base href="${escapeHtmlAttr(opts.baseHref)}">` : "";

  // Scripts. IMPORTANT: the Tailwind runtime and the canvas bridge load as
  // EXTERNAL same-origin scripts (ADR-010): inline scripts are not executed
  // in srcdoc iframes under the app CSP in WebKit, which silently broke the
  // canvas in packaged builds.
  const scripts: string[] = [];
  if (context !== "export") {
    scripts.push('<script src="/tailwind-browser.js"></script>');
    if (context === "canvas") {
      scripts.push('<script src="/canvas-bridge.js"></script>');
    }
  }

  const runScripts = context === "export" ? true : opts.runScripts === true;
  if (runScripts) {
    // Page JavaScript runs via blob: URLs (allowed by script-src blob:).
    const jsUrl = opts.pageJsBlobUrl;
    if (jsUrl) scripts.push(`<script src="${escapeHtmlAttr(jsUrl)}" defer></script>`);
    else if (project.globalJs.trim().length > 0 || page.js.trim().length > 0) {
      // Fallback (no blob support): inline.
      if (project.globalJs.trim().length > 0) scripts.push(`<script>\n${project.globalJs}\n</script>`);
      if (page.js.trim().length > 0) scripts.push(`<script>\n${page.js}\n</script>`);
    }
  }

  const doc = [
    "<!doctype html>",
    `<html ${htmlAttrs.join(" ")}>`,
    "<head>",
    baseTag,
    ...headParts,
    "</head>",
    `<body${bodyClassAttr(opts)}>`,
    bodyHtml,
    ...scripts,
    "</body>",
    "</html>",
    "",
  ]
    .filter((part) => part !== "")
    .join("\n");

  return doc;
}

function bodyClassAttr(opts: BuildDocOptions): string {
  // The body carries the root node id in editing contexts so drops on
  // empty/blank canvas areas resolve to a valid insertion target. Exports
  // must never contain editor identifiers.
  if (opts.context === "export") {
    // Solo los previews (darkBackground) añaden el fondo oscuro; la
    // exportación final no impone ningún fondo al sitio.
    return opts.darkBackground ? ' class="dark:bg-gray-950"' : "";
  }
  // En modo oscuro el lienzo/preview necesitan un fondo de página oscuro: si
  // no, la página se ve blanca y los componentes con variantes dark parece
  // que no se aplican. Es solo del documento de edición (export = sin clase).
  const darkBg = opts.dark ? ' class="dark:bg-gray-950"' : "";
  return `${darkBg} data-tw-id="${opts.page.root.id}"${opts.context === "canvas" ? ' data-canvas="true"' : ""}`;
}

/** Compiles plain CSS blocks for a project/page in cascade order. */
export function collectInlineCss(project: Project, page: EditorPage): string {
  const blocks: string[] = [];
  if (project.globalCss.trim().length > 0) blocks.push(project.globalCss);
  if (page.css.trim().length > 0) blocks.push(page.css);
  return blocks.join("\n\n");
}
