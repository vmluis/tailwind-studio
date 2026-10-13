/**
 * Tree mutation operations.
 *
 * All operations are pure: they return a new root (deep-copied along the
 * mutated path is unnecessary at these sizes; a full copy keeps the code
 * simple and correct, and performance is benchmarked separately).
 */

import {
  cloneNode,
  containsNode,
  findById,
  findParent,
  nid,
  type EditorNode,
} from "./types";

export type DropPosition =
  | { kind: "before"; refId: string }
  | { kind: "after"; refId: string }
  | { kind: "append" }
  | { kind: "prepend" };

/** Tags that may only contain list items. */
const LIST_PARENTS = new Set(["ul", "ol"]);
const LIST_ALLOWED = new Set(["li", "script", "template"]);

/** Simplified HTML content model: which tags may nest in which. */
const BLOCK_LEVEL = new Set([
  "address", "article", "aside", "blockquote", "details", "dialog", "dd", "div",
  "dl", "dt", "fieldset", "figcaption", "figure", "footer", "form", "h1", "h2",
  "h3", "h4", "h5", "h6", "header", "hgroup", "hr", "li", "main", "nav", "ol",
  "p", "pre", "section", "table", "ul",
]);

const PHRASING_ONLY_PARENTS = new Set(["p", "h1", "h2", "h3", "h4", "h5", "h6", "span"]);
const PHRASING = new Set([
  "a", "abbr", "audio", "b", "bdi", "bdo", "br", "button", "canvas", "cite",
  "code", "data", "datalist", "dfn", "em", "embed", "i", "iframe", "img",
  "input", "kbd", "label", "mark", "meter", "noscript", "object", "output",
  "picture", "progress", "q", "ruby", "s", "samp", "select", "small", "span",
  "strong", "sub", "sup", "svg", "template", "textarea", "time", "u", "var",
  "video", "wbr", "#text",
]);

const TABLE_PARENTS = new Set(["table", "thead", "tbody", "tfoot"]);
const TABLE_ALLOWED: Record<string, Set<string>> = {
  table: new Set(["caption", "colgroup", "thead", "tbody", "tfoot", "tr", "col"]),
  thead: new Set(["tr"]),
  tbody: new Set(["tr"]),
  tfoot: new Set(["tr"]),
  tr: new Set(["td", "th"]),
};

/** Returns null when the child may be nested in the parent, else a reason. */
export function nestingViolation(parentTag: string, childTag: string): string | null {
  // El texto y los nodos opacos se aceptan en cualquier padre: los nodos de
  // texto que conserva el IR son whitespace significativo entre elementos en
  // línea, y los comentarios/markup opaco nunca rompen el modelo de contenido.
  if (childTag === "#text" || childTag === "#comment" || childTag === "#raw") {
    return null;
  }
  if (parentTag === "body" || parentTag === "template") return null;

  if (LIST_PARENTS.has(parentTag) && !LIST_ALLOWED.has(childTag)) {
    return `<${childTag}> cannot be placed inside <${parentTag}>; only <li> items are allowed.`;
  }
  if (PHRASING_ONLY_PARENTS.has(parentTag) && BLOCK_LEVEL.has(childTag)) {
    return `Block element <${childTag}> cannot be placed inside <${parentTag}>.`;
  }
  if (PHRASING_ONLY_PARENTS.has(parentTag) && !PHRASING.has(childTag)) {
    return `<${childTag}> cannot be placed inside <${parentTag}>.`;
  }
  if (TABLE_PARENTS.has(parentTag)) {
    const allowed = TABLE_ALLOWED[parentTag];
    if (allowed && !allowed.has(childTag)) {
      return `<${childTag}> cannot be placed inside <${parentTag}>.`;
    }
  }
  if (parentTag === "tr") {
    const allowed = TABLE_ALLOWED["tr"] ?? new Set<string>();
    if (!allowed.has(childTag)) {
      return `<${childTag}> cannot be placed inside <tr>; use <td> or <th>.`;
    }
  }
  if ((parentTag === "td" || parentTag === "th") && TABLE_PARENTS.has(childTag)) {
    return `Table structure elements cannot be nested directly inside <${parentTag}>.`;
  }
  if ((parentTag === "dl") && !["dt", "dd", "div", "script", "template"].includes(childTag)) {
    return `<${childTag}> cannot be placed inside <dl>; use <dt> or <dd>.`;
  }
  // Inline parents accept anything except a duplicate <html>/<body>.
  if (childTag === "body" || childTag === "html" || childTag === "head") {
    return `Cannot insert <${childTag}> inside another element.`;
  }
  return null;
}

/** Whether `nodes` may be moved into `parent` without nesting violations. */
export function canDropInto(parent: EditorNode, child: EditorNode): string | null {
  if (containsNode(child, parent)) {
    return "An element cannot be moved into its own descendant.";
  }
  // Check every descendant tag that would land directly under `parent`.
  const topNodes = child.tag === "body" ? child.children : [child];
  for (const top of topNodes) {
    const violation = nestingViolation(parent.tag, top.tag);
    if (violation) return violation;
  }
  return null;
}

/** Finds the insertion index for a position inside `parent`. */
function resolveIndex(parent: EditorNode, position: DropPosition): number {
  switch (position.kind) {
    case "append":
      return parent.children.length;
    case "prepend":
      return 0;
    case "before":
    case "after": {
      const refIdx = parent.children.findIndex((c) => c.id === position.refId);
      if (refIdx === -1) return parent.children.length;
      return position.kind === "before" ? refIdx : refIdx + 1;
    }
  }
}

export function insertNode(
  root: EditorNode,
  parentId: string,
  node: EditorNode,
  position: DropPosition = { kind: "append" },
): EditorNode {
  const newRoot = cloneNode(root, true);
  const parent = findById(newRoot, parentId);
  if (!parent) throw new Error(`Parent ${parentId} not found`);
  const index = resolveIndex(parent, position);
  parent.children.splice(Math.max(0, index), 0, node);
  return newRoot;
}

export function removeNodes(root: EditorNode, ids: string[]): EditorNode {
  const idSet = new Set(ids);
  const newRoot = cloneNode(root, true);
  const removeRec = (node: EditorNode): void => {
    node.children = node.children.filter((c) => !idSet.has(c.id));
    node.children.forEach(removeRec);
  };
  removeRec(newRoot);
  return newRoot;
}

/** Moves the first node in `ids` (others must share a parent) to a new position. */
export function moveNode(
  root: EditorNode,
  id: string,
  parentId: string,
  position: DropPosition = { kind: "append" },
): EditorNode {
  const newRoot = cloneNode(root, true);
  const node = findById(newRoot, id);
  const targetParent = findById(newRoot, parentId);
  if (!node || !targetParent) throw new Error("Move target not found");
  const violation = canDropInto(targetParent, node);
  if (violation) throw new Error(violation);

  // Detach from current parent.
  const currentParent = findParent(newRoot, id);
  currentParent?.children.splice(
    currentParent.children.findIndex((c) => c.id === id),
    1,
  );

  const index = resolveIndex(targetParent, position);
  targetParent.children.splice(Math.max(0, index), 0, node);
  return newRoot;
}

/** Duplicates nodes; returns the new root and cloned ids (old → new). */
export function duplicateNodes(
  root: EditorNode,
  ids: string[],
): { root: EditorNode; newIds: string[] } {
  const newRoot = cloneNode(root, true);
  const newIds: string[] = [];
  for (const id of ids) {
    const node = findById(newRoot, id);
    const parent = findParent(newRoot, id);
    if (!node || !parent) continue;
    const copy = cloneNode(node);
    parent.children.splice(parent.children.indexOf(node) + 1, 0, copy);
    newIds.push(copy.id);
  }
  return { root: newRoot, newIds };
}

/** Wraps each node in `ids` with the given wrapper (all in one wrapper). */
export function wrapNodes(root: EditorNode, ids: string[], wrapperTag: string): EditorNode {
  const newRoot = cloneNode(root, true);
  const idSet = new Set(ids);
  // Wrap the selected children of the FIRST ancestor that owns them; do not
  // recurse into the wrapper (prevents runaway nesting).
  const wrapRec = (node: EditorNode): void => {
    const idx = node.children.findIndex((c) => idSet.has(c.id));
    if (idx === -1) {
      node.children.forEach(wrapRec);
      return;
    }
    const selected = node.children.filter((c) => idSet.has(c.id));
    node.children = node.children.filter((c) => !idSet.has(c.id));
    const wrapper: EditorNode = {
      id: nid(),
      tag: wrapperTag,
      attrs: {},
      classes: [],
      children: selected,
    };
    node.children.splice(Math.min(idx, node.children.length), 0, wrapper);
  };
  wrapRec(newRoot);
  return newRoot;
}

/** Unwraps the given nodes, lifting children into their parent. */
export function unwrapNodes(root: EditorNode, ids: string[]): EditorNode {
  const idSet = new Set(ids);
  const newRoot = cloneNode(root, true);
  const rec = (node: EditorNode): void => {
    const newChildren: EditorNode[] = [];
    for (const child of node.children) {
      if (idSet.has(child.id)) {
        newChildren.push(...child.children);
      } else {
        newChildren.push(child);
        rec(child);
      }
    }
    node.children = newChildren;
  };
  rec(newRoot);
  return newRoot;
}

/** Reorders a sibling before/after another sibling. */
export function reorderSibling(root: EditorNode, id: string, refId: string, place: "before" | "after"): EditorNode {
  const newRoot = cloneNode(root, true);
  const parent = findParent(newRoot, id);
  if (!parent) throw new Error("Parent not found");
  const from = parent.children.findIndex((c) => c.id === id);
  const to = parent.children.findIndex((c) => c.id === refId);
  if (from === -1 || to === -1) throw new Error("Sibling not found");
  const [node] = parent.children.splice(from, 1);
  const insertAt = place === "before" ? to : to + 1;
  parent.children.splice(from < to ? insertAt - 1 : insertAt, 0, node!);
  return newRoot;
}
