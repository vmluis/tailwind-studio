import { describe, expect, it } from "vitest";
import { checkPage, checkProject, summarize, findLegacyClasses } from "../src/core/issues";
import { createPage, createProject } from "../src/core/project";
import { el, type EditorNode } from "../src/core/types";
import { parseFragment } from "../src/core/parse";

function page(id: string, name: string, html: string): { id: string; name: string; root: EditorNode } {
  const { nodes } = parseFragment(html);
  return { id, name, root: el("body", { children: nodes }) };
}

describe("issue checks", () => {
  it("flags missing alt text on images", () => {
    const issues = checkPage(page("p1", "Home", '<img src="a.png">'));
    const alt = issues.find((i) => i.category === "Images" && i.message.includes("alt"));
    expect(alt?.level).toBe("error");
    expect(alt?.nodeId).toBeTruthy();
  });

  it("accepts decorative images with empty alt", () => {
    const issues = checkPage(page("p1", "Home", '<img src="a.png" alt="">'));
    expect(issues.some((i) => i.message.includes("missing an alt"))).toBe(false);
  });

  it("flags empty links and buttons", () => {
    const issues = checkPage(page("p1", "Home", '<a href="/x"></a><button></button>'));
    expect(issues.some((i) => i.category === "Links" && i.level === "error")).toBe(true);
    expect(issues.some((i) => i.category === "Buttons" && i.level === "error")).toBe(true);
  });

  it("accepts links and buttons with aria-labels", () => {
    const issues = checkPage(page("p1", "Home", '<a href="#" aria-label="Close"></a><button aria-label="Menu"></button>'));
    expect(issues.some((i) => i.level === "error")).toBe(false);
  });

  it("flags duplicate ids", () => {
    const issues = checkPage(page("p1", "Home", '<div id="a"></div><span id="a"></span>'));
    const dup = issues.find((i) => i.category === "Ids");
    expect(dup?.level).toBe("error");
    expect(dup?.message).toContain("Duplicate");
  });

  it("flags heading jumps and missing h1", () => {
    const jump = checkPage(page("p1", "Home", "<h1>A</h1><h3>B</h3>"));
    expect(jump.some((i) => i.message.includes("jumps"))).toBe(true);

    const noH1 = checkPage(page("p1", "Home", "<h2>A</h2><h3>B</h3>"));
    expect(noH1.some((i) => i.message.includes("No <h1>"))).toBe(true);
  });

  it("flags multiple h1s", () => {
    const issues = checkPage(page("p1", "Home", "<h1>A</h1><h1>B</h1>"));
    expect(issues.some((i) => i.message.includes("2 <h1>"))).toBe(true);
  });

  it("flags form controls without labels", () => {
    const issues = checkPage(page("p1", "Home", '<input type="text">'));
    expect(issues.some((i) => i.category === "Forms" && i.level === "warning")).toBe(true);
  });

  it("accepts labelled form controls", () => {
    const issues = checkPage(page("p1", "Home", '<label for="e">Email</label><input id="e" type="email">'));
    expect(issues.some((i) => i.category === "Forms")).toBe(false);
  });

  it("notes inline styles as info", () => {
    const issues = checkPage(page("p1", "Home", '<div style="color:red">x</div>'));
    expect(issues.some((i) => i.level === "info" && i.category === "Styles")).toBe(true);
  });

  it("summarizes levels", () => {
    const issues = checkPage(page("p1", "Home", '<img src="a.png"><h2>A</h2><input>'));
    const summary = summarize(issues);
    expect(summary.errors).toBeGreaterThanOrEqual(1);
    expect(summary.warnings).toBeGreaterThanOrEqual(1);
    expect(summary.infos).toBeGreaterThanOrEqual(1);
  });

  it("checks the whole project, skipping hidden pages", () => {
    const project = createProject("Checks");
    project.pages[0]!.root = el("body", {
      children: parseFragment('<img src="x.png">').nodes,
    });
    const hiddenPage = createPage("Hidden");
    hiddenPage.id = "p2";
    hiddenPage.root = el("body", { children: parseFragment("<button></button>").nodes });
    project.pages.push(hiddenPage);
    project.pages[1]!.hidden = true;
    const issues = checkProject(project);
    expect(issues.every((i) => i.pageId === project.pages[0]!.id)).toBe(true);
  });

  it("detects legacy outline-none", () => {
    expect(findLegacyClasses(["outline-none", "flex"])).toEqual(["outline-none"]);
  });
});

describe("dead links", () => {
  it("flags internal links with no matching page", () => {
    const project = createProject("Links");
    project.pages[0]!.fileName = "index.html";
    project.pages[0]!.root = el("body", {
      children: parseFragment('<a href="about.html">About</a><a href="index.html">Home</a><a href="https://x.com">X</a><a href="#sec">Anchor</a>').nodes,
    });
    const issues = checkProject(project);
    const dead = issues.filter((i) => i.category === "Links" && i.level === "error");
    expect(dead.length).toBe(1);
    expect(dead[0]!.message).toContain("about.html");
  });

  it("ignores links to hidden pages", () => {
    const project = createProject("Hidden Link");
    project.pages[0]!.fileName = "index.html";
    const hidden = createPage("Secret");
    hidden.fileName = "secret.html";
    hidden.hidden = true;
    project.pages.push(hidden);
    project.pages[0]!.root = el("body", {
      children: parseFragment('<a href="secret.html">S</a>').nodes,
    });
    const issues = checkProject(project);
    expect(issues.some((i) => i.message.includes("secret.html") && i.level === "error")).toBe(true);
  });
});
