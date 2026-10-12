import { createProject } from "../src/core/project";
import { parseFragment } from "../src/core/parse";
import { BUILTIN_COMPONENTS } from "../src/core/components";
import type { EditorNode, Project } from "../src/core/types";

/** Inserts raw HTML into the project's active page body (first element node). */
export function insertHtmlIntoProject(project: Project, html: string): EditorNode {
  const { nodes } = parseFragment(html);
  const node = nodes.find((n) => n.tag !== "#text" && n.tag !== "#comment") ?? nodes[0]!;
  project.pages[0]!.root.children.push(node);
  return node;
}

/** Inserts a built-in library component into the project's active page body. */
export function insertComponentIntoProject(project: Project, componentId: string): EditorNode {
  const component = BUILTIN_COMPONENTS.find((c) => c.id === componentId);
  if (!component) throw new Error(`Unknown component: ${componentId}`);
  return insertHtmlIntoProject(project, component.html);
}

/** Creates a project with a heading + paragraph + button + image page. */
export function seedContentProject(name = "Seeded"): Project {
  const project = createProject(name);
  insertComponentIntoProject(project, "hero");
  insertHtmlIntoProject(project, '<button type="button" class="rounded-lg bg-blue-600 px-4 py-2 text-white">Click me</button>');
  project.assets.push({ id: "asset-seed", name: "photo.png", kind: "image" });
  insertHtmlIntoProject(project, '<img src="photo.png" alt="Seeded photo">');
  return project;
}
