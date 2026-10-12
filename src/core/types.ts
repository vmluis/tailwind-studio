/**
 * Tailwind Studio — editor document model (IR).
 *
 * The document model is the single source of truth for the visual editor.
 * It stores hierarchy, attributes, class tokens, component identity and
 * project references, and supports deterministic serialization back to HTML.
 *
 * Invariants:
 * - Every element node has a stable, unique `id` within its page.
 * - `class` is NOT stored in attrs; it lives in `classes` (order preserving).
 * - Unsupported constructs are preserved as opaque nodes, never discarded.
 */

export const TEXT_TAG = "#text";
export const COMMENT_TAG = "#comment";
export const RAW_TAG = "#raw";
export const ROOT_TAG = "body";

/** A node in the editable document tree. */
export interface EditorNode {
  /** Stable identity, independent of DOM order. */
  id: string;
  /** HTML tag name, or #text / #comment / #raw for leaf kinds. */
  tag: string;
  /** All attributes except `class` (kept in `classes`). */
  attrs: Record<string, string>;
  /** Class tokens in source order. */
  classes: string[];
  children: EditorNode[];
  /** Set when this node is the root of a reusable component instance. */
  componentInstanceId?: string;
  /** User-facing label shown in the outline (e.g. "Avocado Card"). */
  label?: string;
  /** Locked nodes reject move/delete operations in the canvas. */
  locked?: boolean;
}

/** A page inside a project. */
export interface EditorPage {
  id: string;
  name: string;
  /** File name used at export time (e.g. "about.html"). */
  fileName: string;
  meta: {
    title: string;
    lang: string;
    description: string;
  };
  /** The document root (`body` tag node). */
  root: EditorNode;
  /** Page-specific plain CSS (appended after the compiled Tailwind CSS). */
  css: string;
  /** Page-specific JavaScript (deferred, appended at end of body). */
  js: string;
  /** Non-managed head elements preserved on import (links, styles, metas). */
  headExtras: string[];
  /** Hidden pages are excluded from export. */
  hidden?: boolean;
}

export type AssetKind = "image" | "font" | "svg" | "video" | "other";

/** A project asset stored under <project>/assets/. */
export interface AssetEntry {
  id: string;
  name: string;
  kind: AssetKind;
  mime?: string;
}

/** An editable property slot of a reusable component definition. */
export interface ComponentPropDef {
  id: string;
  name: string;
  type: "text" | "image";
  /** Node id inside the definition's template that this prop edits. */
  targetNodeId: string;
  /** For image props: which attribute holds the URL. */
  imageAttr?: "src";
  defaultValue: string;
}

/** A reusable component definition (template + editable props). */
export interface ComponentDef {
  id: string;
  name: string;
  /** Template root node (a single element). */
  root: EditorNode;
  props: ComponentPropDef[];
  createdAt: string;
}

/** Breakpoint definition (Tailwind v4 defaults). */
export interface BreakpointDef {
  name: string;
  minWidth: number;
}

export interface ProjectSettings {
  /** CSS compiled by Tailwind; `inputCss` is the entry stylesheet. */
  inputCss: string;
  /** Extra classes that must exist in the built CSS (v4 `@source inline`). */
  safelist: string[];
  /** Google Fonts family names loaded by the project. */
  googleFonts: string[];
  /** Custom design tokens rendered into `@theme`. */
  themeColors: { name: string; value: string }[];
  themeFonts: { name: string; value: string }[];
  /** Spacing scale tokens: `--spacing-<name>` → `p-<name>`, `gap-<name>`, … */
  themeSpacing: { name: string; value: string }[];
  /** Arbitrary CSS variable tokens: `--<name>` → `bg-(--<name>)`, etc. */
  themeVars: { name: string; value: string }[];
}

export interface Project {
  schemaVersion: number;
  name: string;
  createdAt: string;
  updatedAt: string;
  pages: EditorPage[];
  assets: AssetEntry[];
  components: ComponentDef[];
  settings: ProjectSettings;
  /** Project-wide CSS appended after Tailwind output. */
  globalCss: string;
  /** Project-wide JS included on every page. */
  globalJs: string;
  /** Page id used as the export's index.html. */
  homepageId: string | null;
}

export const SCHEMA_VERSION = 1;

/** Default Tailwind v4 input stylesheet for new projects. */
export function defaultInputCss(): string {
  return '@import "tailwindcss";\n';
}

/** v4 default breakpoints (min-width, rem). */
export const DEFAULT_BREAKPOINTS: BreakpointDef[] = [
  { name: "sm", minWidth: 40 },
  { name: "md", minWidth: 48 },
  { name: "lg", minWidth: 64 },
  { name: "xl", minWidth: 80 },
  { name: "2xl", minWidth: 96 },
];

let idCounter = 0;

/** Generates a stable unique node id. */
export function nid(prefix = "n"): string {
  idCounter += 1;
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}${idCounter.toString(36)}${rand}`;
}

/** Resets the id counter — tests only. */
export function __resetIdCounter(): void {
  idCounter = 0;
}

export function isTextNode(node: EditorNode): boolean {
  return node.tag === TEXT_TAG;
}

export function isCommentNode(node: EditorNode): boolean {
  return node.tag === COMMENT_TAG;
}

export function isRawNode(node: EditorNode): boolean {
  return node.tag === RAW_TAG;
}

export function isElementNode(node: EditorNode): boolean {
  return !isTextNode(node) && !isCommentNode(node) && !isRawNode(node);
}

export function isComponentInstance(node: EditorNode): boolean {
  return typeof node.componentInstanceId === "string";
}

/** Creates a fresh element node. */
export function el(
  tag: string,
  opts: {
    id?: string;
    attrs?: Record<string, string>;
    classes?: string[];
    children?: EditorNode[];
    label?: string;
  } = {},
): EditorNode {
  const node: EditorNode = {
    id: opts.id ?? nid(),
    tag,
    attrs: opts.attrs ?? {},
    classes: opts.classes ?? [],
    children: opts.children ?? [],
  };
  if (opts.label) node.label = opts.label;
  return node;
}

/** Creates a text node. */
export function text(value: string): EditorNode {
  return { id: nid(), tag: TEXT_TAG, attrs: { value }, classes: [], children: [] };
}

/** Creates a comment node. */
export function comment(value: string): EditorNode {
  return { id: nid(), tag: COMMENT_TAG, attrs: { value }, classes: [], children: [] };
}

/** Creates an opaque raw node holding pre-serialized markup. */
export function raw(markup: string): EditorNode {
  return { id: nid(), tag: RAW_TAG, attrs: { value: markup }, classes: [], children: [] };
}

/** Deep clone with new ids unless `keepIds` is set. */
export function cloneNode<T extends EditorNode>(node: T, keepIds = false): T {
  const copy: EditorNode = {
    id: keepIds ? node.id : nid(),
    tag: node.tag,
    attrs: { ...node.attrs },
    classes: [...node.classes],
    children: node.children.map((c) => cloneNode(c, keepIds)),
  };
  if (node.componentInstanceId) copy.componentInstanceId = node.componentInstanceId;
  if (node.label) copy.label = node.label;
  if (node.locked) copy.locked = true;
  return copy as T;
}

/** True if `descendant` is `node` or lives below it. */
export function containsNode(node: EditorNode, descendant: EditorNode): boolean {
  if (node.id === descendant.id) return true;
  return node.children.some((c) => containsNode(c, descendant));
}

/** Walks the tree with parent + depth references (pre-order). */
export function walkTree(
  node: EditorNode,
  visit: (n: EditorNode, parent: EditorNode | null, depth: number) => void,
): void {
  const rec = (n: EditorNode, parent: EditorNode | null, depth: number): void => {
    visit(n, parent, depth);
    for (const c of n.children) rec(c, n, depth + 1);
  };
  rec(node, null, 0);
}

/** Finds a node by id anywhere in the tree. */
export function findById(root: EditorNode, id: string): EditorNode | null {
  let found: EditorNode | null = null;
  walkTree(root, (n) => {
    if (!found && n.id === id) found = n;
  });
  return found;
}

/** Finds the parent of a node by id. */
export function findParent(root: EditorNode, id: string): EditorNode | null {
  let parent: EditorNode | null = null;
  walkTree(root, (n, p) => {
    if (n.id === id && p) parent = p;
  });
  return parent;
}

/** Collects every id in the subtree (for multi-selection safety). */
export function collectIds(node: EditorNode): string[] {
  const ids: string[] = [];
  walkTree(node, (n) => ids.push(n.id));
  return ids;
}
