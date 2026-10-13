import { describe, expect, it, beforeEach, vi } from "vitest";

const files = new Map<string, string>();

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(async (command: string, args: Record<string, unknown> = {}) => {
    switch (command) {
      case "save_with_backup": {
        const path = args["path"] as string;
        files.set(path, args["contents"] as string);
        return (args["contents"] as string).length;
      }
      case "rename_asset": {
        const dir = `${args["projectDir"] as string}`;
        const from = `${dir}`;
        const to = `${dir}`;
        // Track renames in a side map to verify the call is made.
        files.set(`${from}__renamed__${to}`, "1");
        return null;
      }
      default:
        throw new Error(`Unexpected command in test: ${command}`);
    }
  }),
}));

const { useStore } = await import("../src/state/store");

describe("favorites", () => {
  beforeEach(() => {
    localStorage.clear();
    useStore.getState().closeProject();
  });

  it("toggles favorites and persists them", () => {
    const store = useStore.getState();
    store.toggleFavorite("hero");
    expect(useStore.getState().favorites).toContain("hero");
    expect(localStorage.getItem("tailwindstudio:favorites")).toContain("hero");
    useStore.getState().toggleFavorite("card");
    useStore.getState().toggleFavorite("hero");
    expect(useStore.getState().favorites).not.toContain("hero");
    expect(useStore.getState().favorites).toContain("card");
  });
});

describe("asset rename", () => {
  beforeEach(() => {
    files.clear();
    localStorage.clear();
    useStore.getState().closeProject();
  });

  it("renames an asset and rewrites references across the project", async () => {
    const s = useStore.getState();
    s.newProject("Rename Test");
    await useStore.getState().saveProjectAs("/Users/testuser/x.tws");
    const project = useStore.getState().project!;
    project.assets = [
      { id: "a1", name: "old-photo.png", kind: "image" },
    ];
    useStore.getState().setActivePage(project.pages[0]!.id);
    useStore.setState({ project: { ...project } });

    // Add references in body markup + CSS.
    useStore.getState().insertHtml('<img src="old-photo.png" alt="x">');
    useStore.getState().clearSelection();
    useStore.setState({
      project: {
        ...useStore.getState().project!,
        pages: useStore.getState().project!.pages.map((p) => ({ ...p, css: ".hero { background: url(old-photo.png); }" })),
      },
    });

    const ok = await useStore.getState().renameAsset("old-photo.png", "new-photo.png");
    expect(ok).toBe(true);

    const after = useStore.getState().project!;
    expect(after.assets[0]!.name).toBe("new-photo.png");
    // Body reference rewritten.
    let found = false;
    for (const page of after.pages) {
      const { walkTree } = await import("../src/core/types");
      walkTree(page.root, (node) => {
        for (const v of Object.values(node.attrs)) {
          if (v.includes("new-photo.png")) found = true;
          if (v.includes("old-photo.png")) throw new Error("stale reference remains");
        }
      });
    }
    expect(found).toBe(true);
    // CSS reference rewritten.
    expect(after.pages[0]!.css).toContain("new-photo.png");
    expect(after.pages[0]!.css).not.toContain("old-photo.png");
    // The native rename was invoked.
    expect([...files.keys()].some((k) => k.includes("__renamed__"))).toBe(true);
  });

  it("rejects renaming to an existing asset name", async () => {
    const s = useStore.getState();
    s.newProject("Rename Conflict");
    await useStore.getState().saveProjectAs("/Users/testuser/y.tws");
    const project = useStore.getState().project!;
    project.assets = [
      { id: "a1", name: "a.png", kind: "image" },
      { id: "a2", name: "b.png", kind: "image" },
    ];
    useStore.setState({ project: { ...project } });
    const ok = await useStore.getState().renameAsset("a.png", "b.png");
    expect(ok).toBe(false);
  });

  it("never lets a rename escape the assets directory", async () => {
    const s = useStore.getState();
    s.newProject("Rename Danger");
    await useStore.getState().saveProjectAs("/Users/testuser/z.tws");
    const project = useStore.getState().project!;
    project.assets = [{ id: "a1", name: "ok.png", kind: "image" }];
    useStore.setState({ project: { ...project } });
    await useStore.getState().renameAsset("ok.png", "../../etc/passwd");
    // Whatever the outcome, the asset name stays a single safe component.
    const name = useStore.getState().project!.assets[0]!.name;
    expect(name.includes("/")).toBe(false);
    expect(name.includes("..")).toBe(false);
    expect(name.startsWith(".")).toBe(false);
  });
});

describe("outline reorder arrows", () => {
  it("moves a node up and down within its parent", () => {
    useStore.getState().newProject("Reorder");
    const project = useStore.getState().project!;
    const root = project.pages[0]!.root;
    const a = { id: "a", tag: "p", attrs: {}, classes: [], children: [] };
    const b = { id: "b", tag: "div", attrs: {}, classes: [], children: [] };
    const c = { id: "c", tag: "h1", attrs: {}, classes: [], children: [] };
    root.children = [a, b, c];
    useStore.setState({ project: { ...project, pages: [{ ...project.pages[0]!, root }] } });

    const tags = (): (string | undefined)[] =>
      useStore.getState().project!.pages[0]!.root.children.map((ch) => ch.tag);

    // Move "div" (middle) up → before p.
    useStore.getState().moveSibling("b", "up");
    expect(tags()).toEqual(["div", "p", "h1"]);
    // Move it back down.
    useStore.getState().moveSibling("b", "down");
    expect(tags()).toEqual(["p", "div", "h1"]);
    // Move "h1" (last) up.
    useStore.getState().moveSibling("c", "up");
    expect(tags()).toEqual(["p", "h1", "div"]);
    // Moving the first up / last down is a no-op.
    const s = useStore.getState();
    s.moveSibling("p", "up");
    expect(tags()).toEqual(["p", "h1", "div"]);
    useStore.getState().moveSibling("div", "down");
    expect(tags()).toEqual(["p", "h1", "div"]);
  });

  it("moves past whitespace text nodes like the visual order", () => {
    useStore.getState().newProject("Reorder Text");
    const project = useStore.getState().project!;
    const root = project.pages[0]!.root;
    const t1 = { id: "t1", tag: "#text", attrs: { value: " " }, classes: [], children: [] };
    const a = { id: "a", tag: "span", attrs: {}, classes: [], children: [] };
    const t2 = { id: "t2", tag: "#text", attrs: { value: " " }, classes: [], children: [] };
    const b = { id: "b", tag: "h1", attrs: {}, classes: [], children: [] };
    root.children = [t1, a, t2, b];
    useStore.setState({ project: { ...project, pages: [{ ...project.pages[0]!, root }] } });
    // Element order is what matters (whitespace positions may shift).
    const elementTags = (): string[] =>
      useStore.getState().project!.pages[0]!.root.children.filter((c) => c.tag !== "#text").map((c) => c.tag);
    useStore.getState().moveSibling("b", "up");
    expect(elementTags()).toEqual(["h1", "span"]);
    useStore.getState().moveSibling("b", "down");
    expect(elementTags()).toEqual(["span", "h1"]);
  });

  it("moves are undoable", () => {
    useStore.getState().newProject("Reorder Undo");
    useStore.getState().insertHtml("<p>one</p>");
    useStore.getState().clearSelection();
    useStore.getState().insertHtml("<h2>two</h2>");
    const ids = useStore.getState().project!.pages[0]!.root.children.map((c) => c.id);
    useStore.getState().moveSibling(ids[1]!, "up");
    let tags = useStore.getState().project!.pages[0]!.root.children.map((c) => c.tag);
    expect(tags).toEqual(["h2", "p"]);
    useStore.getState().undo();
    tags = useStore.getState().project!.pages[0]!.root.children.map((c) => c.tag);
    expect(tags).toEqual(["p", "h2"]);
  });
});

describe("spacing drag handles", () => {
  it("adjusts padding sides with coalesced history", () => {
    useStore.getState().newProject("Spacing");
    useStore.getState().insertHtml('<div class="p-2">x</div>');
    const id = useStore.getState().project!.pages[0]!.root.children[0]!.id;
    useStore.getState().adjustSpacing(id, "padding", "t", "4");
    useStore.getState().adjustSpacing(id, "padding", "t", "6");
    useStore.getState().adjustSpacing(id, "padding", "t", "8");
    const classes = useStore.getState().project!.pages[0]!.root.children[0]!.classes;
    // Setting a side expands the all-sides token into the remaining sides.
    expect(classes).toContain("pt-8");
    expect(classes).not.toContain("p-2");
    expect(classes).toEqual(expect.arrayContaining(["px-2", "py-2"]));
    // One undo step for the whole drag.
    useStore.getState().undo();
    expect(useStore.getState().project!.pages[0]!.root.children[0]!.classes).toEqual(["p-2"]);
  });

  it("adjusts margin sides", () => {
    useStore.getState().newProject("Margin Drag");
    useStore.getState().insertHtml("<div>x</div>");
    const id = useStore.getState().project!.pages[0]!.root.children[0]!.id;
    useStore.getState().adjustSpacing(id, "margin", "x", "4");
    expect(useStore.getState().project!.pages[0]!.root.children[0]!.classes).toEqual(["mx-4"]);
  });
});
