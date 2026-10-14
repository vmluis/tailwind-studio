/**
 * IR → HTML serialization.
 *
 * Deterministic, indented, readable output. Values are escaped by context.
 * The serializer can optionally emit `data-tw-id` attributes (used by the
 * editor canvas for element identity); exports always omit them.
 */

import {
  COMMENT_TAG,
  RAW_TAG,
  isElementNode,
  isTextNode,
  type EditorNode,
} from "./types";

/** Tags rendered inline (no added newlines) when all content is inline. */
const INLINE_TAGS = new Set([
  "a", "span", "strong", "em", "b", "i", "u", "s", "small", "code", "kbd",
  "sub", "sup", "mark", "abbr", "cite", "q", "time", "var", "label", "img",
  "svg", "path", "circle", "rect", "line", "polyline", "polygon", "g", "use",
  "defs", "symbol", "clippath", "lineargradient", "stop", "ellipse", "textpath",
  "button", "select", "option", "optgroup", "textarea", "input", "br", "wbr",
  "del", "ins", "picture", "source", "td", "th", "tr", "thead", "tbody", "tfoot",
]);

/** Elements that never have children and self-close. */
const VOID_TAGS = new Set([
  "area", "base", "br", "col", "embed", "hr", "img", "input",
  "link", "meta", "param", "source", "track", "wbr",
]);

/** Raw-text elements: content is emitted verbatim. */
const RAW_TEXT_TAGS = new Set(["script", "style"]);

/**
 * Atributos exclusivos del editor: NUNCA deben aparecer en el código
 * exportado. Se listan explícitamente (en lugar de filtrar por el prefijo
 * `data-tw-`) porque `data-tw-scroll-anim` SÍ es parte del contrato de
 * exportación: lo consume `assets/scroll-animations.js` en el sitio publicado.
 */
const EDITOR_ONLY_ATTRS = new Set(["data-tw-id", "data-twprops", "data-canvas"]);

export function escapeHtmlText(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function unescapeHtmlText(value: string): string {
  return value
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

export interface SerializeOptions {
  /** Emit `data-tw-id` attributes for canvas element identity. */
  includeIds?: boolean;
  /** Indentation unit (default: two spaces). */
  indentUnit?: string;
}

function serializeAttrs(node: EditorNode, opts: SerializeOptions): string {
  const parts: string[] = [];
  const attrNames = Object.keys(node.attrs).filter((k) => {
    if (k === "__rawContent") return false;
    // El documento del lienzo (includeIds) mantiene los atributos de editor;
    // la exportación y la previsualización NUNCA deben llevarlos.
    if (opts.includeIds) return true;
    return !EDITOR_ONLY_ATTRS.has(k);
  });
  for (const name of attrNames) {
    parts.push(`${name}="${escapeHtmlAttr(node.attrs[name] ?? "")}"`);
  }
  if (node.classes.length > 0) {
    const classValue = node.classes.join(" ");
    parts.push(`class="${escapeHtmlAttr(classValue)}"`);
  }
  if (opts.includeIds && isElementNode(node)) {
    parts.push(`data-tw-id="${node.id}"`);
  }
  if (parts.length === 0) return "";
  return " " + parts.join(" ");
}

/** Renders the node's inner content; returns "" when the node is a leaf. */
function renderChildren(node: EditorNode, opts: SerializeOptions, depth: number): string {
  return node.children
    .map((child) => serializeNode(child, opts, depth))
    .join("");
}

export function serializeNode(node: EditorNode, opts: SerializeOptions = {}, depth = 0): string {
  const pad = (opts.indentUnit ?? "  ").repeat(depth);

  if (isTextNode(node)) {
    const value = node.attrs["value"] ?? "";
    // Whitespace-only text nodes render as-is (no indent padding), which
    // keeps serialization stable across round-trips.
    if (value.trim().length === 0) return escapeHtmlText(value);
    return pad + escapeHtmlText(value);
  }
  if (node.tag === COMMENT_TAG) {
    return `${pad}<!--${node.attrs["value"] ?? ""}-->`;
  }
  if (node.tag === RAW_TAG) {
    return node.attrs["value"] ?? "";
  }

  const tag = node.tag;
  const attrs = serializeAttrs(node, opts);

  if (RAW_TEXT_TAGS.has(tag)) {
    const content = node.attrs["__rawContent"] ?? "";
    return `${pad}<${tag}${attrs}>${content}</${tag}>`;
  }

  if (VOID_TAGS.has(tag) || node.children.length === 0) {
    if (VOID_TAGS.has(tag)) {
      return `${pad}<${tag}${attrs}>`;
    }
    return `${pad}<${tag}${attrs}></${tag}>`;
  }

  const inner = renderChildren(node, opts, depth + 1);

  if (shouldRenderInline(node)) {
    // Inline layout: join children with no added whitespace so that
    // meaningful spaces (and flow between inline elements) survive.
    const inlineContent = node.children
      .map((child) => serializeNode(child, opts, 0))
      .join("");
    return `${pad}<${tag}${attrs}>${inlineContent}</${tag}>`;
  }

  return `${pad}<${tag}${attrs}>\n${inner}\n${pad}</${tag}>`;
}

/**
 * Decides whether a node renders on a single line:
 * - inline tags always;
 * - block tags whose children are all text/inline/comment nodes
 *   (keeps `<h1>Hello</h1>` and `<p>See <a>docs</a></p>` compact).
 */
function shouldRenderInline(node: EditorNode): boolean {
  if (node.children.length === 0) return true;
  if (INLINE_TAGS.has(node.tag)) return true;
  return node.children.every(
    (c) => isTextNode(c) || INLINE_TAGS.has(c.tag) || c.tag === COMMENT_TAG || c.tag === RAW_TAG,
  );
}

/** Serializes the body children of a page root. */
export function serializeBodyContent(root: EditorNode, opts: SerializeOptions = {}): string {
  return root.children
    .map((child) => serializeNode(child, opts, 0))
    .join("\n");
}

/** Serializes a standalone fragment (for copy/paste of subtrees). */
export function serializeNodes(nodes: EditorNode[], opts: SerializeOptions = {}): string {
  return nodes.map((n) => serializeNode(n, opts, 0)).join("\n");
}
