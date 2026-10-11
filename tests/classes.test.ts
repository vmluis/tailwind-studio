import { describe, expect, it } from "vitest";
import { parseClass, splitClassAttribute, joinClassAttribute, getUtilityValue, formatClass } from "../src/core/classes";
import { readProperty, writeProperty, buildUtilityBase } from "../src/core/inspector";
import { SPECS_BY_ID } from "../src/core/specs";
import { History } from "../src/core/history";

describe("class tokens", () => {
  it("splits and joins class attributes", () => {
    expect(splitClassAttribute("  p-4   md:p-2 ")).toEqual(["p-4", "md:p-2"]);
    expect(joinClassAttribute(["a", "b", "a"])).toBe("a b");
  });

  it("parses variants in canonical order", () => {
    const parsed = parseClass("md:hover:bg-red-500");
    expect(parsed.variants).toEqual(["md", "hover"]);
    expect(parsed.base).toBe("bg-red-500");
    expect(parsed.arbitrary).toBe(false);
  });

  it("handles arbitrary values containing colons", () => {
    const parsed = parseClass("grid-cols-[repeat(3,minmax(0,1fr))]");
    expect(parsed.variants).toEqual([]);
    expect(parsed.arbitrary).toBe(true);
    const withVariant = parseClass("lg:grid-cols-[repeat(2,1fr)]");
    expect(withVariant.variants).toEqual(["lg"]);
    expect(withVariant.base).toBe("grid-cols-[repeat(2,1fr)]");
  });

  it("formats tokens", () => {
    expect(formatClass(["md", "hover"], "bg-blue-500")).toBe("md:hover:bg-blue-500");
  });
});

describe("getUtilityValue", () => {
  it("finds the current value for a variant set", () => {
    const classes = ["p-4", "md:p-8", "text-center", "unknown-class"];
    expect(getUtilityValue(classes, [], ["p"]).value).toBe("4");
    expect(getUtilityValue(classes, ["md"], ["p"]).value).toBe("8");
    expect(getUtilityValue(classes, [], ["px"]).value).toBeNull();
  });
});

describe("inspector writeProperty", () => {
  it("sets a keyword property and replaces the old one", () => {
    const display = SPECS_BY_ID["display"]!;
    const out = writeProperty(["block", "p-4"], display, { variants: [], side: "all", value: "flex" });
    expect(out).toContain("flex");
    expect(out).not.toContain("block");
    expect(out).toContain("p-4");
  });

  it("keeps other font-size/text-align/text-color tokens apart", () => {
    const size = SPECS_BY_ID["fontSize"]!;
    const align = SPECS_BY_ID["textAlign"]!;
    const color = SPECS_BY_ID["textColor"]!;
    let classes = writeProperty([], size, { variants: [], side: "all", value: "lg" });
    classes = writeProperty(classes, color, { variants: [], side: "all", value: "red-500" });
    classes = writeProperty(classes, align, { variants: [], side: "all", value: "center" });
    expect(classes).toEqual(expect.arrayContaining(["text-lg", "text-red-500", "text-center"]));
  });

  it("replaces a conflicting side value", () => {
    const padding = SPECS_BY_ID["padding"]!;
    let classes = writeProperty([], padding, { variants: [], side: "x", value: "4" });
    classes = writeProperty(classes, padding, { variants: [], side: "x", value: "8" });
    expect(classes).toEqual(["px-8"]);
  });

  it("expands an all-sides value when setting one side", () => {
    const padding = SPECS_BY_ID["padding"]!;
    let classes = writeProperty([], padding, { variants: [], side: "all", value: "4" });
    classes = writeProperty(classes, padding, { variants: [], side: "t", value: "8" });
    expect(classes).toEqual(expect.arrayContaining(["pt-8", "pr-4", "pb-4", "pl-4", "px-4", "py-4"]));
    expect(classes).not.toContain("p-4");
  });

  it("keeps unspecific side values when setting all sides", () => {
    const padding = SPECS_BY_ID["padding"]!;
    let classes = writeProperty([], padding, { variants: [], side: "t", value: "2" });
    classes = writeProperty(classes, padding, { variants: [], side: "all", value: "6" });
    expect(classes).toEqual(["p-6"]);
  });

  it("applies breakpoint variants", () => {
    const width = SPECS_BY_ID["width"]!;
    const out = writeProperty(["w-full"], width, { variants: ["md"], side: "all", value: "1/2" });
    expect(out).toEqual(["w-full", "md:w-1/2"]);
  });

  it("preserves unknown classes", () => {
    const display = SPECS_BY_ID["display"]!;
    const out = writeProperty(["my-unknown", "x-clamped-by-tool"], display, { variants: [], side: "all", value: "grid" });
    expect(out).toEqual(expect.arrayContaining(["my-unknown", "x-clamped-by-tool", "grid"]));
  });

  it("clears a property when value is null", () => {
    const display = SPECS_BY_ID["display"]!;
    const out = writeProperty(["flex", "hover:flex"], display, { variants: [], side: "all", value: null });
    expect(out).toEqual(["hover:flex"]);
  });

  it("does not remove border colors when changing border width", () => {
    const width = SPECS_BY_ID["borderWidth"]!;
    let classes = ["border", "border-red-500"];
    classes = writeProperty(classes, width, { variants: [], side: "all", value: "2" });
    expect(classes).toContain("border-red-500");
    expect(classes).toContain("border-2");
  });

  it("reads values back", () => {
    const padding = SPECS_BY_ID["padding"]!;
    const classes = ["p-4", "pt-2"];
    expect(readProperty(classes, padding, [], "t").value).toBe("2");
    expect(readProperty(classes, padding, [], "b").value).toBe("4");
    expect(readProperty(classes, padding, [], "b").inheritedFrom).toBe("p-4");
  });

  it("builds arbitrary utilities for unknown units", () => {
    const padding = SPECS_BY_ID["padding"]!;
    const margin = SPECS_BY_ID["margin"]!;
    expect(buildUtilityBase(padding, "all", "13px")).toBe("p-[13px]");
    expect(buildUtilityBase(padding, "all", "auto")).toBeNull();
    expect(buildUtilityBase(margin, "x", "auto")).toBe("mx-auto");
    const bg = SPECS_BY_ID["bgColor"]!;
    expect(buildUtilityBase(bg, "all", "#ff0000")).toBe("bg-[#ff0000]");
  });
});

describe("history", () => {
  it("records undo/redo transactions", () => {
    const state = { count: 0 };
    const history = new History<{ count: number }>(() => state);
    history.transact("first", () => {
      state.count = 1;
    });
    history.transact("second", () => {
      state.count = 2;
    });
    expect(history.canUndo).toBe(true);
    const undo1 = history.undo(state);
    expect(undo1?.state.count).toBe(1);
    const redo1 = history.redo({ count: 1 });
    expect(redo1?.state.count).toBe(2);
  });

  it("coalesces rapid edits with the same key", () => {
    const state = { text: "" };
    const history = new History<{ text: string }>(() => state);
    history.transact("typing", () => {
      state.text = "a";
    }, "text-edit");
    history.transact("typing", () => {
      state.text = "ab";
    }, "text-edit");
    history.transact("typing", () => {
      state.text = "abc";
    }, "text-edit");
    const undo = history.undo(state);
    expect(undo?.state.text).toBe("");
    expect(history.canUndo).toBe(false);
  });

  it("does not record anything for no-op transactions", () => {
    const state = { v: 1 };
    const history = new History<{ v: number }>(() => state);
    history.begin("noop");
    history.commit();
    expect(history.canUndo).toBe(false);
  });
});
