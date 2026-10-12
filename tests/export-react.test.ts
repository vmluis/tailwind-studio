import { describe, expect, it } from "vitest";
import { pageToReact, componentName, buildReactFiles } from "../src/core/exportReact";
import { createProject } from "../src/core/project";
import { parseFragment } from "../src/core/parse";
import type { EditorNode } from "../src/core/types";

function body(html: string): EditorNode {
  return { id: "root", tag: "body", attrs: {}, classes: [], children: parseFragment(html).nodes };
}

describe("React export", () => {
  it("names components from page names", () => {
    expect(componentName("Home")).toBe("Home");
    expect(componentName("about us")).toBe("AboutUs");
    expect(componentName("123 start")).toBe("Page123Start");
  });

  it("converts class to className and self-closes void elements", () => {
    const out = pageToReact(
      {
        name: "Home",
        fileName: "index.html",
        root: body('<section class="py-8"><img src="a.png" alt="x"><br></section>'),
        js: "",
      },
      "jsx",
    );
    expect(out.fileName).toBe("index.jsx");
    expect(out.content).toContain("export default function Home()");
    expect(out.content).toContain('className="py-8"');
    expect(out.content).toContain("<img");
    expect(out.content).toContain("/>");
    expect(out.content).not.toContain("<br>");
    expect(out.content).not.toContain("</br>");
  });

  it("maps htmlFor and other React attribute names", () => {
    const out = pageToReact(
      {
        name: "Form",
        fileName: "form.html",
        root: body('<div><label for="email" class="block">Email</label><input id="email" type="email" tabindex="1"></div>'),
        js: "",
      },
      "jsx",
    );
    expect(out.content).toContain('htmlFor="email"');
    expect(out.content).toContain('tabIndex="1"');
    expect(out.content).not.toContain('for="email"');
  });

  it("converts style attributes to JSX style objects", () => {
    const out = pageToReact(
      {
        name: "Styled",
        fileName: "s.html",
        root: body('<div style="color: red; font-weight: 700">x</div>'),
        js: "",
      },
      "jsx",
    );
    expect(out.content).toContain("style={{");
    expect(out.content).toContain('"color": "red"');
    expect(out.content).toContain('"fontWeight": 700');
  });

  it("emits TSX with a return type and react import", () => {
    const out = pageToReact(
      { name: "Home", fileName: "index.html", root: body("<h1>Hi</h1>"), js: "" },
      "tsx",
    );
    expect(out.fileName).toBe("index.tsx");
    expect(out.content).toContain("import type { JSX }");
    expect(out.content).toContain("(): JSX.Element");
  });

  it("converts HTML comments to JSX expression comments", () => {
    const out = pageToReact(
      { name: "C", fileName: "c.html", root: body("<div><!-- note --></div>"), js: "" },
      "jsx",
    );
    expect(out.content).toContain("{/* note */}");
  });

  it("wraps multiple root children in a fragment", () => {
    const out = pageToReact(
      { name: "Multi", fileName: "m.html", root: body("<h1>a</h1><p>b</p>"), js: "" },
      "jsx",
    );
    expect(out.content).toContain("<>");
    expect(out.content).toContain("</>");
  });

  it("keeps text with braces in expression containers", () => {
    const out = pageToReact(
      { name: "Braces", fileName: "b.html", root: body("<p>value = {x}</p>"), js: "" },
      "jsx",
    );
    expect(out.content).toContain('{"value = {x}"}');
  });

  it("warns about event handler attributes", () => {
    const out = pageToReact(
      { name: "E", fileName: "e.html", root: body('<button onclick="go()">Go</button>'), js: "" },
      "jsx",
    );
    expect(out.warnings.join(" ")).toContain("onclick");
  });

  it("escapes nothing dangerous in text nodes", () => {
    const out = pageToReact(
      { name: "T", fileName: "t.html", root: body("<p>a < b & c</p>"), js: "" },
      "jsx",
    );
    expect(out.content).toContain('{"a < b & c"}');
  });

  it("resolves component instances and builds a site with an index", () => {
    const project = createProject("React Site");
    project.components.push({
      id: "comp1",
      name: "Card",
      root: parseFragment('<div class="card">Hi</div>').nodes[0]!,
      props: [],
      createdAt: new Date().toISOString(),
    });
    const inst = parseFragment("<span>x</span>").nodes[0]!;
    inst.componentInstanceId = "comp1";
    project.pages[0]!.root.children = [inst];
    const { files, warnings } = buildReactFiles(project, "jsx");
    const paths = files.map((f) => f.path);
    expect(paths).toContain("src/pages/index.js");
    const home = files.find((f) => f.path.endsWith("index.jsx"))!;
    // The instance was replaced by the definition template.
    expect(home.content).toContain('<div className="card">');
    expect(home.content).not.toContain("componentInstanceId");
    expect(warnings).toEqual([]);
  });

  it("skips hidden pages", () => {
    const project = createProject("Hidden");
    const second = { ...project.pages[0]!, id: "p2", name: "Secret", hidden: true };
    project.pages.push(second);
    const { files } = buildReactFiles(project, "jsx");
    expect(files.some((f) => f.path.includes("Secret"))).toBe(false);
  });
});
