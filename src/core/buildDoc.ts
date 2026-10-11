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
  /** Inlined script text of the Tailwind browser runtime (canvas/preview). */
  tailwindRuntimeScript?: string;
  /** Inlined editor bridge script (canvas only). */
  editorScript?: string;
  /** Compiled stylesheet href for export (e.g. "assets/main.css"). */
  cssHref?: string;
  /** Extra CSS inlined for canvas/preview (global + page CSS). */
  inlineCss?: string;
  /** True when the preview/canvas shows dark appearance. */
  dark?: boolean;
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
  if (opts.dark) htmlAttrs.push('class="dark"');

  const baseTag = opts.baseHref ? `<base href="${escapeHtmlAttr(opts.baseHref)}">` : "";

  // Scripts: tailwind runtime first, then editor bridge; page JS only in
  // contexts where the user opted in.
  const scripts: string[] = [];
  if (context === "canvas") {
    if (opts.tailwindRuntimeScript) scripts.push(`<script>${opts.tailwindRuntimeScript}</script>`);
    if (opts.editorScript) scripts.push(`<script>${opts.editorScript}</script>`);
  } else {
    if (opts.tailwindRuntimeScript) scripts.push(`<script>${opts.tailwindRuntimeScript}</script>`);
  }

  const runScripts = context === "export" ? true : opts.runScripts === true;
  if (runScripts && project.globalJs.trim().length > 0) {
    scripts.push(`<script>\n${project.globalJs}\n</script>`);
  }
  if (runScripts && page.js.trim().length > 0) {
    scripts.push(`<script>\n${page.js}\n</script>`);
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
  if (opts.context === "canvas") return " data-canvas=\"true\"";
  return "";
}

/** Compiles plain CSS blocks for a project/page in cascade order. */
export function collectInlineCss(project: Project, page: EditorPage): string {
  const blocks: string[] = [];
  if (project.globalCss.trim().length > 0) blocks.push(project.globalCss);
  if (page.css.trim().length > 0) blocks.push(page.css);
  return blocks.join("\n\n");
}
