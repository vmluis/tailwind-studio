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
