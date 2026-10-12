/**
 * Performance regression — realistic project sizes must stay interactive.
 *
 * Thresholds are generous (CI-safe) but catch algorithmic blowups: e.g. the
 * diffing or history paths accidentally becoming quadratic.
 */

import { describe, expect, it } from "vitest";
import { createProject } from "../src/core/project";
import { insertHtmlIntoProject } from "./helpers";
import { serializeBodyContent } from "../src/core/serialize";
import { parseHtml } from "../src/core/parse";
import { walkTree, cloneNode, type EditorNode, type Project } from "../src/core/types";
import { History } from "../src/core/history";

/** Builds a page with `sections` hero/feature blocks and N elements each. */
function buildLargeProject(sections: number): Project {
  const project = createProject("Perf");
  for (let s = 0; s < sections; s++) {
    insertHtmlIntoProject(project, `
<section class="py-16 px-4">
  <div class="max-w-6xl mx-auto grid gap-8 lg:grid-cols-3">
    <div class="rounded-xl border border-gray-200 p-6">
      <h3 class="text-lg font-semibold">Feature ${s}-a</h3>
      <p class="text-gray-600">Description text for feature ${s}-a with some words.</p>
      <a href="#" class="text-blue-600">Learn more</a>
    </div>
    <div class="rounded-xl border border-gray-200 p-6">
      <h3 class="text-lg font-semibold">Feature ${s}-b</h3>
      <p class="text-gray-600">Description text for feature ${s}-b with some words.</p>
      <a href="#" class="text-blue-600">Learn more</a>
    </div>
    <div class="rounded-xl border border-gray-200 p-6">
      <h3 class="text-lg font-semibold">Feature ${s}-c</h3>
      <p class="text-gray-600">Description text for feature ${s}-c with some words.</p>
      <a href="#" class="text-blue-600">Learn more</a>
    </div>
  </div>
</section>`);
  }
  return project;
}

function countNodes(root: EditorNode): number {
  let n = 0;
  walkTree(root, () => {
    n += 1;
  });
  return n;
}

describe("performance", () => {
  it("builds a 1500+ element document", () => {
    const project = buildLargeProject(80);
    const nodes = countNodes(project.pages[0]!.root);
    expect(nodes).toBeGreaterThan(1500);
  });

  it("serializes a ~1500 element page in well under a second", () => {
    const project = buildLargeProject(80);
    const root = project.pages[0]!.root;
    const start = performance.now();
    const html = serializeBodyContent(root);
    const elapsed = performance.now() - start;
    expect(html.length).toBeGreaterThan(10_000);
    expect(elapsed).toBeLessThan(500);
  });

  it("re-parses a ~1500 element page quickly (round trip)", () => {
    const project = buildLargeProject(60);
    const html = serializeBodyContent(project.pages[0]!.root);
    const start = performance.now();
    parseHtml(`<html><body>${html}</body></html>`);
    const elapsed = performance.now() - start;
    expect(elapsed).toBeLessThan(1000);
  });

  it("keeps document snapshot history bounded for a large document", () => {
    const project = buildLargeProject(40);
    let doc = structuredClone(project);
    const history = new History<Project>(() => doc, 100);
    const start = performance.now();
    for (let i = 0; i < 50; i++) {
      const clone = structuredClone(doc);
      clone.name = `Edit ${i}`;
      history.begin("edit");
      doc = clone;
      history.commit();
    }
    const elapsed = performance.now() - start;
    expect(history.canUndo).toBe(true);
    const snapshot = history.undo(doc);
    expect(snapshot?.state.name).toBe("Edit 48");
    // 50 snapshots of a large document must stay well within a frame budget
    // per edit (this also guards against accidental quadratic cloning).
    expect(elapsed / 50).toBeLessThan(100);
  });

  it("walks large trees without quadratic behavior", () => {
    const root = buildLargeProject(80).pages[0]!.root;
    const start = performance.now();
    for (let i = 0; i < 10; i++) {
      walkTree(cloneNode(root, true), () => {});
    }
    const elapsed = performance.now() - start;
    // 10 full clones + walks of a 1500+ node tree.
    expect(elapsed).toBeLessThan(3000);
  });
});
