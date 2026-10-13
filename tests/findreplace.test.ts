import { describe, expect, it } from "vitest";
import { findReplaceInProject } from "../src/core/findReplace";
import { createProject } from "../src/core/project";
import { parseFragment } from "../src/core/parse";
import { serializeComponentFile, parseComponentFile } from "../src/core/componentFile";
import { el } from "../src/core/types";

function projectWith(html: string): ReturnType<typeof createProject> {
  const p = createProject("FR");
  p.pages[0]!.root = el("body", { children: parseFragment(html).nodes });
  return p;
}

describe("find & replace", () => {
  it("replaces across class tokens", () => {
    const p = projectWith('<div class="text-red-500 bg-blue-500 p-4"></div>');
    const { project, result } = findReplaceInProject(p, {
      query: "red", replace: "green", scope: "page", pageId: p.pages[0]!.id,
      matchCase: false, wholeToken: false,
    });
    const classes = project.pages[0]!.root.children[0]!.classes;
    expect(classes).toContain("text-green-500");
    expect(result.details.classes).toBe(1);
  });

  it("respects whole-token matching", () => {
    const p = projectWith('<div class="p-4 px-4 p-4"></div>');
    const { project, result } = findReplaceInProject(p, {
      query: "p-4", replace: "p-8", scope: "page", pageId: p.pages[0]!.id,
      matchCase: false, wholeToken: true,
    });
    const classes = project.pages[0]!.root.children[0]!.classes;
    expect(classes).toEqual(["p-8", "px-4", "p-8"]);
    expect(result.details.classes).toBe(2);
  });

  it("replaces in attribute values", () => {
    const p = projectWith('<img src="old.png"><a href="old.png">x</a>');
    const { project, result } = findReplaceInProject(p, {
      query: "old.png", replace: "new.png", scope: "project", pageId: null,
      matchCase: true, wholeToken: false,
    });
    expect(project.pages[0]!.root.children[0]!.attrs["src"]).toBe("new.png");
    expect(result.details.attrs).toBe(2);
  });

  it("scope page only changes that page", () => {
    const p = createProject("Scope");
    p.pages[0]!.root = el("body", { children: parseFragment('<div class="a-red"></div>').nodes });
    const second = { ...p.pages[0]!, id: "p2", name: "P2" };
    second.root = el("body", { children: parseFragment('<div class="a-red"></div>').nodes });
    p.pages.push(second);
    const { project, result } = findReplaceInProject(p, {
      query: "red", replace: "blue", scope: "page", pageId: p.pages[0]!.id,
      matchCase: false, wholeToken: false,
    });
    expect(project.pages[0]!.root.children[0]!.classes).toEqual(["a-blue"]);
    expect(project.pages[1]!.root.children[0]!.classes).toEqual(["a-red"]);
    expect(result.pagesTouched).toBe(1);
  });

  it("empty query is a no-op", () => {
    const p = projectWith('<div class="p-4"></div>');
    const { project, result } = findReplaceInProject(p, {
      query: "", replace: "x", scope: "project", pageId: null,
      matchCase: false, wholeToken: false,
    });
    expect(result.replacements).toBe(0);
    expect(project.pages[0]!.root.children[0]!.classes).toEqual(["p-4"]);
  });

  it("treats $ sequences in the replacement as literal text", () => {
    // Regresión INC-12: con reemplazo por cadena, `$&`/`$1` del texto de
    // reemplazo se interpretaban como patrones y corrompían el resultado.
    const p = projectWith('<div class="p-4"></div>');
    const { project } = findReplaceInProject(p, {
      query: "p-4", replace: "[$&|$1]", scope: "project", pageId: null,
      matchCase: false, wholeToken: true,
    });
    expect(project.pages[0]!.root.children[0]!.classes).toEqual(["[$&|$1]"]);
  });
});

describe("component files", () => {
  const def = {
    id: "c1",
    name: "Card",
    root: { id: "r", tag: "div", attrs: { class: "card" }, classes: ["card"], children: [] },
    props: [],
    createdAt: "2026-01-01T00:00:00.000Z",
  };

  it("round-trips component definitions", () => {
    const text = serializeComponentFile([def as never]);
    const parsed = parseComponentFile(text);
    expect(parsed.errors).toEqual([]);
    expect(parsed.components.length).toBe(1);
    expect(parsed.components[0]!.name).toBe("Card");
    expect(parsed.components[0]!.root.classes).toEqual(["card"]);
  });

  it("rejects non-component files", () => {
    expect(parseComponentFile("{}").errors.length).toBeGreaterThan(0);
    expect(parseComponentFile("not json").errors.length).toBeGreaterThan(0);
    expect(parseComponentFile('{"format":"other"}').errors.length).toBeGreaterThan(0);
  });

  it("skips malformed entries with an error", () => {
    const text = JSON.stringify({ format: "twcomp", version: 1, components: [{ bad: true }] });
    const parsed = parseComponentFile(text);
    expect(parsed.components.length).toBe(0);
    expect(parsed.errors.join(" ")).toContain("malformed");
  });

  it("warns about future versions but still loads", () => {
    const text = JSON.stringify({ format: "twcomp", version: 99, components: [def] });
    const parsed = parseComponentFile(text);
    expect(parsed.components.length).toBe(1);
    expect(parsed.errors.join(" ")).toContain("newer version");
  });
});
