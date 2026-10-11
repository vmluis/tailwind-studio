import { describe, expect, it } from "vitest";
import { el, text } from "../src/core/types";
import {
  insertNode,
  removeNodes,
  moveNode,
  duplicateNodes,
  wrapNodes,
  unwrapNodes,
  reorderSibling,
  nestingViolation,
  canDropInto,
} from "../src/core/tree";

function tree() {
  const a = el("div", { children: [text("a")] });
  const b = el("div", { children: [text("b")] });
  const body = el("body", { children: [a, b] });
  return { body, a, b };
}

describe("tree operations", () => {
  it("inserts before/after/append", () => {
    const { body, a } = tree();
    const x = el("p");
    const idx = insertNode(body, body.id, x, { kind: "after", refId: a.id });
    const children = idx.children.map((c) => c.children[0]?.attrs["value"]);
    expect(children).toEqual(["a", undefined, "b"]);
    expect(idx.children[1]?.tag).toBe("p");
  });

  it("removes nodes", () => {
    const { body, a } = tree();
    const next = removeNodes(body, [a.id]);
    expect(next.children.length).toBe(1);
  });

  it("moves nodes into a new parent", () => {
    const { body, a } = tree();
    void a;
    const wrapper = el("section", { children: [] });
    const withWrapper = insertNode(body, body.id, wrapper);
    const moved = moveNode(withWrapper, a.id, wrapper.id, { kind: "append" });
    const w = moved.children.find((c) => c.tag === "section")!;
    expect(w.children.length).toBe(1);
    expect(moved.children.filter((c) => c.tag === "div").length).toBe(1);
  });

  it("rejects moving a parent into its own child", () => {
    const { body, a } = tree();
    expect(() => moveNode(body, a.id, a.id)).toThrow();
  });

  it("duplicates a node after the original", () => {
    const { body, a } = tree();
    const { root: next, newIds } = duplicateNodes(body, [a.id]);
    expect(next.children.length).toBe(3);
    expect(newIds.length).toBe(1);
    expect(next.children[1]?.id).toBe(newIds[0]);
  });

  it("wraps and unwraps nodes", () => {
    const { body, a, b } = tree();
    const wrapped = wrapNodes(body, [a.id, b.id], "main");
    const wrapper = wrapped.children[0]!;
    expect(wrapper.tag).toBe("main");
    expect(wrapper.children.length).toBe(2);
    const unwrapped = unwrapNodes(wrapped, [wrapper.id]);
    expect(unwrapped.children.length).toBe(2);
    expect(unwrapped.children.every((c) => c.tag === "div")).toBe(true);
  });

  it("reorders siblings", () => {
    const { body, a, b } = tree();
    const next = reorderSibling(body, b.id, a.id, "before");
    expect(next.children[0]?.id).toBe(b.id);
    expect(next.children[1]?.id).toBe(a.id);
  });
});

describe("html content model", () => {
  it("rejects li outside a list", () => {
    expect(nestingViolation("div", "li")).toBeNull();
    expect(nestingViolation("ul", "div")).toMatch(/only <li>/);
    expect(nestingViolation("ul", "li")).toBeNull();
    expect(nestingViolation("p", "div")).toMatch(/Block element/);
    expect(nestingViolation("body", "div")).toBeNull();
    expect(nestingViolation("tr", "td")).toBeNull();
    expect(nestingViolation("tr", "div")).toMatch(/<td> or <th>/);
    expect(nestingViolation("table", "tr")).toBeNull();
    expect(nestingViolation("table", "span")).toMatch(/cannot be placed/);
  });

  it("rejects dropping into a descendant", () => {
    const parent = el("div", { children: [el("section", { children: [el("p")] })] });
    const section = parent.children[0]!;
    // The parent cannot move into its own child…
    expect(canDropInto(section, parent)).toMatch(/descendant/);
    // …but the child can move into the parent.
    expect(canDropInto(parent, section)).toBeNull();
  });
});
