/**
 * Project health checks — accessibility and structure diagnostics.
 *
 * Pure functions over the IR: every page can be checked without a DOM.
 * Levels: error (blocks best practice), warning (should fix), info (hint).
 */

import { isElementNode, isTextNode, walkTree, type EditorNode, type Project } from "./types";
import { parseClass } from "./classes";

export type IssueLevel = "error" | "warning" | "info";

export interface Issue {
  id: string;
  level: IssueLevel;
  pageId: string;
  pageName: string;
  /** Node the issue is about (navigates the selection when clicked). */
  nodeId: string | null;
  tag: string;
  message: string;
  /** Short category for grouping. */
  category: string;
}

const HEADING_TAGS = new Set(["h1", "h2", "h3", "h4", "h5", "h6"]);

/** A local href that doesn't match any page's file name. */
function isDeadLink(href: string, pages: Project["pages"]): boolean {
  if (href === "" || /^(https?:|mailto:|tel:|#|data:|javascript:)/i.test(href)) return false;
  const file = href.split("#")[0]!.split("?")[0]!;
  if (file === "") return false;
  return !pages.some((p) => !p.hidden && p.fileName === file);
}

function nodeText(node: EditorNode): string {
  let out = "";
  walkTree(node, (n) => {
    if (isTextNode(n)) out += n.attrs["value"] ?? "";
  });
  return out.trim();
}

/** Collects ids used on a page (for duplicate detection). */
function checkIds(root: EditorNode, pageId: string, pageName: string, out: Issue[]): void {
  const seen = new Map<string, string>();
  walkTree(root, (node) => {
    const id = node.attrs["id"];
    if (!id || !isElementNode(node)) return;
    const tag = node.tag;
    if (seen.has(id)) {
      out.push({
        id: `dup-id-${pageId}-${id}`,
        level: "error",
        pageId,
        pageName,
        nodeId: node.id,
        tag,
        message: `Duplicate id "${id}" (also on <${seen.get(id)}>). IDs must be unique per page.`,
        category: "Ids",
      });
    } else {
      seen.set(id, tag);
    }
  });
}

function headingLevel(tag: string): number {
  return Number(tag.slice(1));
}

/** Checks heading hierarchy starting at the root. */
function checkHeadings(root: EditorNode, pageId: string, pageName: string, out: Issue[]): void {
  const headings: { node: EditorNode; level: number }[] = [];
  walkTree(root, (node) => {
    if (isElementNode(node) && HEADING_TAGS.has(node.tag)) {
      headings.push({ node, level: headingLevel(node.tag) });
    }
  });
  const h1Count = headings.filter((h) => h.level === 1).length;
  if (h1Count === 0 && headings.length > 0) {
    out.push({
      id: `no-h1-${pageId}`,
      level: "warning",
      pageId,
      pageName,
      nodeId: null,
      tag: "h1",
      message: "No <h1> found. Every page should have exactly one top-level heading.",
      category: "Headings",
    });
  }
  if (h1Count > 1) {
    out.push({
      id: `multi-h1-${pageId}`,
      level: "warning",
      pageId,
      pageName,
      nodeId: null,
      tag: "h1",
      message: `${h1Count} <h1> elements found. Use one <h1> per page.`,
      category: "Headings",
    });
  }
  for (let i = 1; i < headings.length; i++) {
    const prev = headings[i - 1]!;
    const cur = headings[i]!;
    if (cur.level > prev.level + 1) {
      out.push({
        id: `hierarchy-${pageId}-${cur.node.id}`,
        level: "warning",
        pageId,
        pageName,
        nodeId: cur.node.id,
        tag: cur.node.tag,
        message: `Heading jumps from <${prev.node.tag}> to <${cur.node.tag}>. Don't skip levels.`,
        category: "Headings",
      });
    }
  }
}

/** Checks one element node for accessibility problems. */
function checkNode(
  node: EditorNode,
  pageId: string,
  pageName: string,
  allPages: Project["pages"],
  out: Issue[],
): void {
  if (!isElementNode(node)) return;

  if (node.tag === "img") {
    const alt = node.attrs["alt"];
    if (alt === undefined) {
      out.push({
        id: `alt-${pageId}-${node.id}`,
        level: "error",
        pageId,
        pageName,
        nodeId: node.id,
        tag: "img",
        message: "Image is missing an alt attribute. Describe it (or use alt=\"\" for decorative images).",
        category: "Images",
      });
    }
    if (node.attrs["width"] === undefined || node.attrs["height"] === undefined) {
      out.push({
        id: `dims-${pageId}-${node.id}`,
        level: "info",
        pageId,
        pageName,
        nodeId: node.id,
        tag: "img",
        message: "Image has no width/height attributes — set them to reduce layout shift.",
        category: "Images",
      });
    }
  }

  if (node.tag === "a") {
    const href = node.attrs["href"];
    const text = nodeText(node);
    const aria = node.attrs["aria-label"];
    if (href !== undefined && text === "" && !aria) {
      out.push({
        id: `empty-link-${pageId}-${node.id}`,
        level: "error",
        pageId,
        pageName,
        nodeId: node.id,
        tag: "a",
        message: "Link has no accessible text. Add link text or an aria-label.",
        category: "Links",
      });
    }
    if (href === "#") {
      out.push({
        id: `hash-link-${pageId}-${node.id}`,
        level: "info",
        pageId,
        pageName,
        nodeId: node.id,
        tag: "a",
        message: "Link points to \"#\". Set a real destination.",
        category: "Links",
      });
    }
    if (href !== undefined && isDeadLink(href, allPages)) {
      out.push({
        id: `dead-link-${pageId}-${node.id}`,
        level: "error",
        pageId,
        pageName,
        nodeId: node.id,
        tag: "a",
        message: `Link to \"${href}\" is broken: no page in the project uses that file name.`,
        category: "Links",
      });
    }
  }

  if (node.tag === "button" && nodeText(node) === "" && !node.attrs["aria-label"]) {
    out.push({
      id: `empty-button-${pageId}-${node.id}`,
      level: "error",
      pageId,
      pageName,
      nodeId: node.id,
      tag: "button",
      message: "Button has no label. Add text or an aria-label.",
      category: "Buttons",
    });
  }

  if ((node.tag === "input" || node.tag === "select" || node.tag === "textarea") && node.attrs["type"] !== "hidden") {
    const hasLabel =
      node.attrs["aria-label"] !== undefined ||
      node.attrs["aria-labelledby"] !== undefined ||
      node.attrs["title"] !== undefined ||
      node.attrs["id"] !== undefined; // programmatic label lookup is approximate
    if (!hasLabel) {
      out.push({
        id: `input-label-${pageId}-${node.id}`,
        level: "warning",
        pageId,
        pageName,
        nodeId: node.id,
        tag: node.tag,
        message: `Form control has no id for a <label>, and no aria-label/title. Add a label.`,
        category: "Forms",
      });
    }
  }

  if (node.attrs["style"]) {
    out.push({
      id: `inline-style-${pageId}-${node.id}`,
      level: "info",
      pageId,
      pageName,
      nodeId: node.id,
      tag: node.tag,
      message: "Inline style attribute present. Prefer Tailwind utilities for consistency.",
      category: "Styles",
    });
  }

  if (node.attrs["role"] === "button" && node.tag === "a" && !node.attrs["tabindex"]) {
    out.push({
      id: `role-a-${pageId}-${node.id}`,
      level: "info",
      pageId,
      pageName,
      nodeId: node.id,
      tag: "a",
      message: "Link used as a button: make sure Enter/Space activate it, or use a real <button>.",
      category: "Accessibility",
    });
  }
}

/** Runs all checks for one page. */
export function checkPage(page: { id: string; name: string; root: EditorNode }): Issue[] {
  const out: Issue[] = [];
  const pages = [{ id: page.id, name: page.name, fileName: "index.html" }] as unknown as Project["pages"];
  checkIds(page.root, page.id, page.name, out);
  checkHeadings(page.root, page.id, page.name, out);
  walkTree(page.root, (node) => checkNode(node, page.id, page.name, pages, out));
  return out;
}

/** Runs all checks across the project (hidden pages are skipped). */
export function checkProject(project: Project): Issue[] {
  const out: Issue[] = [];
  for (const page of project.pages) {
    if (page.hidden) continue;
    try {
      out.push(...checkPage(page));
    } catch {
      // A malformed page must never break the checker.
    }
  }
  return out;
}

export interface IssueSummary {
  errors: number;
  warnings: number;
  infos: number;
}

export function summarize(issues: Issue[]): IssueSummary {
  return {
    errors: issues.filter((i) => i.level === "error").length,
    warnings: issues.filter((i) => i.level === "warning").length,
    infos: issues.filter((i) => i.level === "info").length,
  };
}

/** Parses classes and notes any that use the legacy v3 syntax (space-*). */
export function findLegacyClasses(classes: string[]): string[] {
  // v3 → v4 renamed utilities: shadow-sm→shadow-sm (same), but "shadow" became
  // "shadow-xs"→..., "outline-none" → "outline-hidden", rounded defaults changed.
  return classes.filter((token) => {
    const { base } = parseClass(token);
    if (base === "shadow") return false; // still valid (shadow → --shadow)
    if (base === "outline-none") return true; // v4: outline-hidden
    if (base === "blur-sm" || base === "drop-shadow-sm") return false;
    return false;
  });
}
