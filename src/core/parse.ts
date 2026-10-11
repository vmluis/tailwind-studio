/**
 * HTML → IR parsing.
 *
 * Uses the platform DOMParser (browser in production, happy-dom in tests).
 * Parsing is loss-tolerant: unknown elements, attributes, comments and
 * third-party markup are preserved rather than discarded.
 */

import {
  ROOT_TAG,
  TEXT_TAG,
  type EditorNode,
  type EditorPage,
  el,
  nid,
  raw,
  text as textNode,
  comment as commentNode,
} from "./types";

/** Elements whose text content must not be HTML-escaped. */
const RAW_TEXT_TAGS = new Set(["script", "style"]);

/** Attributes we normalize or drop for a cleaner visual model. */
const SKIP_ATTRS = new Set(["class"]);

export interface ParseResult {
  root: EditorNode;
  /** Non-managed head elements preserved verbatim (links, styles, scripts, meta). */
  headExtras: string[];
  /** Language from <html lang>. */
  lang: string;
  /** <title> text. */
  title: string;
  /** <meta name="description"> content, if any. */
  description: string;
  /** Warnings collected while parsing (never fatal). */
  warnings: string[];
}

export interface ParseFragmentResult {
  nodes: EditorNode[];
  warnings: string[];
}

function attrsFromElement(element: Element): Record<string, string> {
  const attrs: Record<string, string> = {};
  for (const attr of Array.from(element.attributes)) {
    if (SKIP_ATTRS.has(attr.name.toLowerCase())) continue;
    attrs[attr.name] = attr.value;
  }
  return attrs;
}

function classesFromElement(element: Element): string[] {
  const cls = element.getAttribute("class");
  if (!cls) return [];
  return cls.split(/\s+/).filter((c) => c.length > 0);
}

/** Whitespace-only text nodes that carry no meaning are dropped, except
 *  between inline-level siblings where a space changes rendering. */
const INLINE_TAGS = new Set([
  "a", "span", "strong", "em", "b", "i", "u", "s", "small", "code", "kbd",
  "sub", "sup", "mark", "abbr", "cite", "q", "time", "var", "label", "img",
  "svg", "button", "select", "textarea", "input", "br", "wbr", "del", "ins",
]);

function convertDomNode(node: Node, warnings: string[]): EditorNode | null {
  if (node.nodeType === 3 /* Node.TEXT_NODE */) {
    const value = node.nodeValue ?? "";
    if (value.length === 0) return null;
    return textNode(value);
  }
  if (node.nodeType === 8 /* Node.COMMENT_NODE */) {
    const value = node.nodeValue ?? "";
    if (value.trim().length === 0) return null;
    return commentNode(value);
  }
  if (node.nodeType !== 1 /* Node.ELEMENT_NODE */) {
    // Processing instructions, CDATA, doctypes: keep verbatim when possible.
    const value = node.nodeValue;
    if (value) warnings.push(`Preserved an unsupported node verbatim (${node.nodeName}).`);
    return value ? raw(String(value)) : null;
  }

  const element = node as Element;
  const tag = element.tagName.toLowerCase();

  if (RAW_TEXT_TAGS.has(tag)) {
    // Preserve <script>/<style> content untouched (do not parse or escape).
    return el(tag, {
      attrs: { ...attrsFromElement(element), __rawContent: element.textContent ?? "" },
      classes: tag === "script" ? [] : [],
    });
  }

  // Void elements never have children.
  const VOID = new Set([
    "area", "base", "br", "col", "embed", "hr", "img", "input",
    "link", "meta", "param", "source", "track", "wbr",
  ]);
  if (VOID.has(tag)) {
    return el(tag, { attrs: attrsFromElement(element), classes: classesFromElement(element) });
  }

  const children = convertChildren(element, warnings);
  return el(tag, {
    attrs: attrsFromElement(element),
    classes: classesFromElement(element),
    children,
  });
}

/**
 * Converts a DOM node's children, dropping whitespace-only text nodes that
 * sit between block-level siblings (they carry no meaning), while keeping
 * whitespace between inline siblings where it changes rendering.
 */
function convertChildren(element: Element, warnings: string[]): EditorNode[] {
  const children: EditorNode[] = [];
  for (const child of Array.from(element.childNodes)) {
    if (child.nodeType === 3) {
      const value = child.nodeValue ?? "";
      if (value.trim().length === 0) {
        const prevEl = children[children.length - 1];
        const nextSibling = child.nextSibling;
        const nextIsInline =
          nextSibling !== null &&
          nextSibling.nodeType === 1 &&
          INLINE_TAGS.has((nextSibling as Element).tagName.toLowerCase());
        const prevIsInline =
          prevEl !== undefined && prevEl.tag !== TEXT_TAG && INLINE_TAGS.has(prevEl.tag);
        if (!(nextIsInline || prevIsInline)) continue;
        // Normalize kept whitespace to a single space so parse → serialize →
        // parse round-trips are stable (and rendering is unchanged).
        if (child.nodeType === 3) {
          const normalized = document.createTextNode(" ");
          const converted = convertDomNode(normalized, warnings);
          if (converted) children.push(converted);
          continue;
        }
      }
    }
    const converted = convertDomNode(child, warnings);
    if (converted) children.push(converted);
  }
  return children;
}

/** Parses a full HTML document. */
export function parseHtml(html: string): ParseResult {
  const warnings: string[] = [];
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, "text/html");

  const parseError = doc.querySelector("parsererror");
  if (parseError) {
    warnings.push("The HTML contained syntax errors; the document was recovered by the browser parser.");
  }

  // Head extras: keep non-managed head children verbatim.
  const headExtras: string[] = [];
  const head = doc.head;
  if (head) {
    for (const child of Array.from(head.children)) {
      const tag = child.tagName.toLowerCase();
      if (tag === "title" || tag === "meta" && child.getAttribute("charset")) continue;
      if (tag === "meta" && (child.getAttribute("name")?.startsWith("twstudio") )) continue;
      headExtras.push(child.outerHTML);
    }
  }

  const body = doc.body;
  const children = body ? convertChildren(body, warnings) : [];

  const lang = doc.documentElement.getAttribute("lang") ?? "en";
  const title = doc.title ?? "";
  const description =
    doc.head?.querySelector('meta[name="description"]')?.getAttribute("content") ?? "";

  const root = el(ROOT_TAG, {
    id: nid(),
    attrs: body ? attrsFromElement(body) : {},
    classes: body ? classesFromElement(body) : [],
    children,
  });

  return { root, headExtras, lang, title, description, warnings };
}

/** Parses an HTML fragment into a list of nodes (import/library insertion). */
export function parseFragment(html: string): ParseFragmentResult {
  const warnings: string[] = [];
  const parser = new DOMParser();
  const doc = parser.parseFromString(`<!doctype html><html><body>${html}</body></html>`, "text/html");
  const body = doc.body;
  const nodes: EditorNode[] = [];
  for (const child of Array.from(body.childNodes)) {
    const converted = convertDomNode(child, warnings);
    if (converted) nodes.push(converted);
  }
  return { nodes, warnings };
}

/** Builds an empty page from minimal metadata. */
export function emptyRoot(attrs: Record<string, string> = {}): EditorNode {
  return el(ROOT_TAG, { id: nid(), attrs });
}

/** Parses page HTML into a page-shaped structure. */
export function parsePage(html: string, pageId: string, fileName: string, name: string): EditorPage {
  const parsed = parseHtml(html);
  return {
    id: pageId,
    name,
    fileName,
    meta: {
      title: parsed.title || name,
      lang: parsed.lang || "en",
      description: parsed.description,
    },
    root: parsed.root,
    css: "",
    js: "",
    headExtras: parsed.headExtras,
  };
}
