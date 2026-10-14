/**
 * React export — IR → JSX/TSX components.
 *
 * Each page becomes a function component with the page's HTML structure
 * converted to JSX (className, htmlFor, self-closing tags, JSX comments,
 * style objects). Tailwind classes are preserved verbatim. The compiled CSS,
 * assets and page structure mirror the HTML export so the React output is a
 * first-class target, not a re-serialized string.
 */

import { serializeNodes } from "./serialize";
import { isElementNode, isTextNode, type ComponentDef, type EditorNode, type Project } from "./types";
import { parseFragment } from "./parse";
import { SCROLL_ANIMATION_SCRIPT } from "./animations";

export type ReactDialect = "jsx" | "tsx";

export interface ReactExportOptions {
  destDir: string;
  dialect: ReactDialect;
  /** Copy only referenced assets. */
  skipUnusedAssets: boolean;
}

export interface ReactExportFile {
  path: string;
  content: string;
}

/** HTML attribute → React prop name. */
const ATTR_MAP: Record<string, string> = {
  class: "className",
  for: "htmlFor",
  tabindex: "tabIndex",
  readonly: "readOnly",
  maxlength: "maxLength",
  minlength: "minLength",
  colspan: "colSpan",
  rowspan: "rowSpan",
  autoplay: "autoPlay",
  autofocus: "autoFocus",
  srcset: "srcSet",
  datetime: "dateTime",
  charset: "charSet",
  crossorigin: "crossOrigin",
  novalidate: "noValidate",
  enctype: "encType",
  "accept-charset": "acceptCharset",
  "http-equiv": "httpEquiv",
  fillrule: "fillRule",
  cliprule: "clipRule",
  strokelinecap: "strokeLinecap",
  strokelinejoin: "strokeLinejoin",
  strokeWidth: "strokeWidth",
  viewbox: "viewBox",
  gradientunits: "gradientUnits",
  "pointer-events": "pointerEvents",
};

/** Attributes whose string value should become a React event handler note. */
const EVENT_ATTRS = /^on[a-z]+$/;

const VOID = new Set([
  "area", "base", "br", "col", "embed", "hr", "img", "input",
  "link", "meta", "param", "source", "track", "wbr",
]);

function jsxAttrName(name: string): string {
  if (name.startsWith("data-") || name.startsWith("aria-")) return name;
  const mapped = ATTR_MAP[name];
  if (mapped) return mapped;
  // SVG attributes are camelCase in React; pass others through unchanged.
  return name;
}

/** Converts a style attribute string to a JSX style object. */
function styleToObject(style: string): string {
  const decls = style
    .split(";")
    .map((d) => d.trim())
    .filter((d) => d.includes(":"))
    .map((d) => {
      const [prop, ...rest] = d.split(":");
      const value = rest.join(":").trim();
      const camel = prop!.trim().replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());
      const isNumeric = /^-?[\d.]+$/.test(value);
      return `${JSON.stringify(camel)}: ${isNumeric ? value : JSON.stringify(value)}`;
    });
  return `{{ ${decls.join(", ")} }}`;
}

/** Atributos exclusivos del editor que nunca se emiten en la exportación.
 *  `data-tw-scroll-anim` NO está aquí: es contrato de exportación (lo consume
 *  scroll-animations.js), igual que en serialize.ts. */
const EDITOR_ONLY_ATTRS = new Set(["data-tw-id", "data-twprops", "data-canvas"]);

function attrsToJsx(node: EditorNode): string {
  const parts: string[] = [];
  if (node.classes.length > 0) {
    parts.push(`className=${JSON.stringify(node.classes.join(" "))}`);
  }
  for (const [name, value] of Object.entries(node.attrs)) {
    if (name === "__rawContent" || name === "class") continue;
    if (EDITOR_ONLY_ATTRS.has(name)) continue;
    const jsxName = jsxAttrName(name);
    if (name === "style") {
      parts.push(`style=${styleToObject(value)}`);
    } else if (value === "" && !name.startsWith("data-") && !name.startsWith("aria-")) {
      parts.push(jsxName); // boolean attribute
    } else {
      parts.push(`${jsxName}=${JSON.stringify(value)}`);
    }
  }
  return parts.length > 0 ? " " + parts.join(" ") : "";
}

/** True when the text node needs a JSX expression container to survive. */
function needsExpression(text: string): boolean {
  return text.includes("{") || text.includes("}") || text.includes("<") || text.trim() === "";
}

function nodeToJsx(node: EditorNode, indent: string, depth: number): string {
  if (isTextNode(node)) {
    const value = node.attrs["value"] ?? "";
    // JSX has no HTML entities: plain text is emitted raw; anything with
    // JSX-significant characters goes into a string expression container.
    if (value.trim() === "" || needsExpression(value)) {
      return `${indent}{${JSON.stringify(value)}}`;
    }
    return `${indent}${value}`;
  }
  if (node.tag === "#comment") {
    const value = (node.attrs["value"] ?? "").replace(/\*\//g, "*\\/");
    return `${indent}{/*${value}*/}`;
  }
  if (node.tag === "#raw") {
    return `${indent}{/* unsupported markup preserved below */}\n${indent}<div dangerouslySetInnerHTML={{ __html: ${JSON.stringify(node.attrs["value"] ?? "")} }} />`;
  }

  const tag = node.tag;
  const attrs = attrsToJsx(node);

  if (tag === "script" || tag === "style") {
    const content = node.attrs["__rawContent"] ?? "";
    if (tag === "script") {
      // Scripts cannot be inlined as text in JSX; emit as external reference.
      return `${indent}{/* original <script> content must be moved to a module — see export report */}`;
    }
    return `${indent}<style dangerouslySetInnerHTML={{ __html: ${JSON.stringify(content)} }} />`;
  }

  if (VOID.has(tag) || (node.children.length === 0 && tag !== "script")) {
    return `${indent}<${tag}${attrs} />`;
  }

  const children = node.children
    .map((child) => nodeToJsx(child, indent + "  ", depth + 1))
    .filter((line) => line.trim().length > 0)
    .join("\n");

  // Inline elements stay on one line when all children are text/inline.
  const allText = node.children.every(isTextNode);
  if (allText) {
    const inline = node.children.map((c) => {
      const v = c.attrs["value"] ?? "";
      return needsExpression(v) ? `{${JSON.stringify(v)}}` : v;
    });
    return `${indent}<${tag}${attrs}>${inline.join("")}</${tag}>`;
  }

  return `${indent}<${tag}${attrs}>\n${children}\n${indent}</${tag}>`;
}

/** PascalCase component name from a page name. */
export function componentName(pageName: string): string {
  const cleaned = pageName.replace(/[^a-zA-Z0-9]+/g, " ").trim();
  const pascal = cleaned
    .split(" ")
    .filter((w) => w.length > 0)
    .map((w) => w[0]!.toUpperCase() + w.slice(1))
    .join("");
  return /^[A-Za-z]/.test(pascal) ? pascal : `Page${pascal}`;
}

export interface ReactPageOutput {
  fileName: string;
  componentName: string;
  content: string;
  warnings: string[];
}

/** Converts one page to a React component file. */
export function pageToReact(page: {
  name: string;
  fileName: string;
  root: EditorNode;
  js: string;
}, dialect: ReactDialect): ReactPageOutput {
  const warnings: string[] = [];
  const name = componentName(page.name);
  const ext = dialect === "tsx" ? "tsx" : "jsx";

  // Collect event handler attributes that need manual wiring.
  const walk = (node: EditorNode): void => {
    if (!isElementNode(node)) return;
    for (const attrName of Object.keys(node.attrs)) {
      if (EVENT_ATTRS.test(attrName)) {
        warnings.push(
          `Event attribute "${attrName}" on <${node.tag}> needs a React handler (string handlers are not valid in JSX).`,
        );
      }
    }
    node.children.forEach(walk);
  };
  walk(page.root);

  // Body content (the root IS the body wrapper).
  const inner = page.root.children
    .map((child) => nodeToJsx(child, "      ", 0))
    .filter((l) => l.trim().length > 0);

  // Page JS becomes a module side-effect import hint.
  const jsComment = page.js.trim()
    ? `\n      {/* Page JavaScript — move to a module or useEffect hook:\n${page.js
        .split("\n")
        .map((l) => `         ${l}`)
        .join("\\n")}\n      */}`
    : "";

  const header = dialect === "tsx" ? "" : "";
  const returnType = dialect === "tsx" ? ": JSX.Element " : "";
  const imports = dialect === "tsx" ? 'import type { JSX } from "react";\n' : "";

  const content = `${imports}${header}export default function ${name}()${returnType}{
  return (
${inner.length === 1 ? inner[0] : `    <>\n${inner.map((l) => "  " + l).join("\\n")}\n    </>`}${jsComment.length > 0 ? "\\n" + jsComment.replace(/\\n {6}/g, "\\n      ") : ""}
  );
}
`;
  return {
    fileName: page.fileName.replace(/\.html?$/i, `.${ext}`),
    componentName: name,
    content,
    warnings,
  };
}

/** Resolves instances of project components into their template content. */
export function resolveComponents(root: EditorNode, defs: ComponentDef[]): EditorNode {
  if (defs.length === 0) return root;
  const byId = new Map(defs.map((d) => [d.id, d]));
  const resolve = (node: EditorNode): EditorNode => {
    if (node.componentInstanceId) {
      const def = byId.get(node.componentInstanceId);
      if (def) {
        // Replace with the definition template, preserving the instance id
        // only as a comment so the output stays clean.
        return { ...cloneForReact(def.root) };
      }
    }
    return { ...node, children: node.children.map(resolve) };
  };
  return { ...root, children: root.children.map(resolve) };
}

function cloneForReact(node: EditorNode): EditorNode {
  return { ...node, children: node.children.map(cloneForReact) };
}

/** Full React site export (components + CSS + assets metadata). */
export function buildReactFiles(
  project: Project,
  dialect: ReactDialect,
): { files: ReactExportFile[]; warnings: string[] } {
  const warnings: string[] = [];
  const files: ReactExportFile[] = [];

  for (const page of project.pages) {
    if (page.hidden) continue;
    const resolved = resolveComponents(page.root, project.components);
    const out = pageToReact(
      { name: page.name, fileName: page.fileName, root: resolved, js: page.js },
      dialect,
    );
    files.push({ path: `src/pages/${out.fileName}`, content: out.content });
    warnings.push(...out.warnings.map((w) => `${page.name}: ${w}`));
  }

  // A scroll-animation runtime note when needed.
  const needsScroll = project.pages.some(
    (p) => !p.hidden && JSON.stringify(p.root).includes("data-tw-scroll-anim"),
  );
  if (needsScroll) {
    files.push({
      path: "src/scroll-animations.js",
      content:
        "// Generated by Tailwind Studio: activates on-scroll animations.\n" +
        "// Import this once in your app root (e.g. main.tsx).\n" +
        SCROLL_ANIMATION_SCRIPT +
        "\n",
    });
  }

  // An index that re-exports every page component.
  const names = project.pages
    .filter((p) => !p.hidden)
    .map((p) => ({ file: p.fileName.replace(/\.html?$/i, dialect === "tsx" ? ".tsx" : ".jsx"), name: componentName(p.name) }));
  if (names.length > 0) {
    const index = names
      .map((n) => `export { default as ${n.name} } from "./${n.file.replace(/\.(j|t)sx$/, "")}";`)
      .join("\\n");
    files.push({ path: `src/pages/index.${dialect === "tsx" ? "ts" : "js"}`, content: index + "\\n" });
  }

  return { files, warnings };
}

export { serializeNodes, parseFragment };
