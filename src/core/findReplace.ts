/**
 * Project-wide find & replace — operates on the document model.
 */

import { isElementNode, walkTree, type Project } from "./types";

export interface FindReplaceOptions {
  query: string;
  replace: string;
  scope: "page" | "project";
  /** Page id (for the "page" scope). */
  pageId: string | null;
  matchCase: boolean;
  /** Match whole class tokens only (classes mode). */
  wholeToken: boolean;
}

export interface FindReplaceResult {
  replacements: number;
  pagesTouched: number;
  details: { classes: number; attrs: number; text: number };
}

function matches(needle: string, haystack: string, matchCase: boolean, wholeToken: boolean, inList: boolean): boolean {
  if (needle === "") return false;
  if (inList && wholeToken) {
    return matchCase ? haystack === needle : haystack.toLowerCase() === needle.toLowerCase();
  }
  return matchCase ? haystack.includes(needle) : haystack.toLowerCase().includes(needle.toLowerCase());
}

function replaceIn(
  haystack: string,
  needle: string,
  replacement: string,
  matchCase: boolean,
): string {
  if (matchCase) {
    return haystack.split(needle).join(replacement);
  }
  // Case-insensitive replace via regex with escaped needle.
  const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  // Función de reemplazo: si no, secuencias como $& o $1 del texto de
  // reemplazo se interpretarían como patrones y corromperían el resultado.
  return haystack.replace(new RegExp(escaped, "gi"), () => replacement);
}

type EditorNodeLike = import("./types").EditorNode;

/** Applies find/replace across the project; returns a new project + counts. */
export function findReplaceInProject(
  project: Project,
  opts: FindReplaceOptions,
): { project: Project; result: FindReplaceResult } {
  const counts = { classes: 0, attrs: 0, text: 0 };
  if (opts.query === "") {
    return { project, result: { replacements: 0, pagesTouched: 0, details: counts } };
  }

  const pages = project.pages.filter((p) =>
    opts.scope === "project" ? true : p.id === opts.pageId,
  );

  const newPages = project.pages.map((page) => {
    if (!pages.includes(page)) return page;
    const root = cloneForReplace(page.root);
    walkTree(root, (node) => {
      if (!isElementNode(node)) return;
      // Class tokens.
      const newClasses: string[] = [];
      for (const token of node.classes) {
        if (matches(opts.query, token, opts.matchCase, opts.wholeToken, true)) {
          newClasses.push(replaceIn(token, opts.query, opts.replace, opts.matchCase));
          counts.classes += 1;
        } else {
          newClasses.push(token);
        }
      }
      node.classes = newClasses;
      // Attributes.
      for (const [name, value] of Object.entries(node.attrs)) {
        if (name === "__rawContent") continue;
        if (matches(opts.query, value, opts.matchCase, opts.wholeToken, false)) {
          node.attrs[name] = replaceIn(value, opts.query, opts.replace, opts.matchCase);
          counts.attrs += 1;
        }
      }
    });
    return { ...page, root };
  });

  return {
    project: { ...project, pages: newPages, updatedAt: new Date().toISOString() },
    result: {
      replacements: counts.classes + counts.attrs + counts.text,
      pagesTouched: counts.classes + counts.attrs + counts.text > 0 ? pages.length : 0,
      details: counts,
    },
  };
}

function cloneForReplace(node: EditorNodeLike): EditorNodeLike {
  return {
    ...node,
    attrs: { ...node.attrs },
    classes: [...node.classes],
    children: node.children.map(cloneForReplace),
  };
}
