/**
 * Persistence integration: exercises the real store save/open/recovery flows
 * against a mocked Tauri command layer (in-memory filesystem).
 */

import { describe, expect, it, beforeEach, vi } from "vitest";

interface StoredFile {
  path: string;
  content: string;
}

const files = new Map<string, StoredFile>();

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(async (command: string, args: Record<string, unknown> = {}) => {
    switch (command) {
      case "save_with_backup":
      case "write_text_file": {
        const path = args["path"] as string;
        const existing = files.get(path);
        if (command === "save_with_backup" && existing) {
          files.set(path.replace(/project\.json$/, "project.bak"), existing);
        }
        const content = args["contents"] as string;
        files.set(path, { path, content });
        return content.length;
      }
      case "read_text_file": {
        const path = args["path"] as string;
        const file = files.get(path);
        if (!file) throw new Error(`ENOENT: ${path}`);
        return file.content;
      }
      case "save_recovery": {
        const dir = (args["projectDir"] as string) + "/.recovery";
        files.set(`${dir}/${args["name"] as string}`, { path: `${dir}/${args["name"]}`, content: args["contents"] as string });
        return null;
      }
      case "list_recovery": {
        const dir = (args["projectDir"] as string) + "/.recovery";
        return [...files.keys()].filter((p) => p.startsWith(dir)).map((p) => p.slice(dir.length + 1));
      }
      case "read_recovery": {
        const dir = (args["projectDir"] as string) + "/.recovery";
        const file = files.get(`${dir}/${args["name"] as string}`);
        if (!file) throw new Error("missing recovery file");
        return file.content;
      }
      case "delete_recovery": {
        const dir = (args["projectDir"] as string) + "/.recovery";
        files.delete(`${dir}/${args["name"] as string}`);
        return null;
      }
      default:
        throw new Error(`Unexpected command in test: ${command}`);
    }
  }),
}));

const { useStore } = await import("../src/state/store");
const PROJECT_DIR = "/Users/testuser/Desktop/My-Site.tws";

describe("project persistence (mocked fs)", () => {
  beforeEach(() => {
    files.clear();
    useStore.getState().closeProject();
  });

  it("saves and reopens a project without losing content", async () => {
    const store = useStore.getState();
    store.newProject("My Site");
    useStore.getState().insertLibraryComponent("hero");
    useStore.getState().clearSelection(); // insert the next one at body level
    useStore.getState().insertLibraryComponent("card");
    const before = useStore.getState().project!;

    // Save As → atomic write through the (mocked) native layer.
    const saved = await useStore.getState().saveProjectAs(PROJECT_DIR);
    expect(saved).toBe(true);
    expect(files.has(`${PROJECT_DIR}/project.json`)).toBe(true);
    const written = JSON.parse(files.get(`${PROJECT_DIR}/project.json`)!.content);
    expect(written.pages[0].root.children.length).toBe(2);

    // Close and reopen.
    useStore.getState().closeProject();
    expect(useStore.getState().project).toBeNull();
    const result = await useStore.getState().openProjectDir(PROJECT_DIR);
    expect(result.ok).toBe(true);
    const after = useStore.getState().project!;
    expect(after.name).toBe(before.name);
    expect(after.pages[0]!.root.children.length).toBe(2);
    expect(after.pages[0]!.root.children[0]?.tag).toBe("section");
    expect(useStore.getState().dirty).toBe(false);
  });

  it("writes a rolling .bak on save and survives a re-save", async () => {
    useStore.getState().newProject("Backup Test");
    useStore.getState().insertLibraryComponent("heading-1");
    useStore.getState().clearSelection();
    await useStore.getState().saveProjectAs(PROJECT_DIR);
    useStore.getState().insertLibraryComponent("paragraph");
    await useStore.getState().saveProject();
    expect(files.has(`${PROJECT_DIR}/project.bak`)).toBe(true);
    const bak = JSON.parse(files.get(`${PROJECT_DIR}/project.bak`)!.content);
    expect(bak.pages[0].root.children.length).toBe(1);
    const current = JSON.parse(files.get(`${PROJECT_DIR}/project.json`)!.content);
    expect(current.pages[0].root.children.length).toBe(2);
  });

  it("autosaves a recovery snapshot and restores it", async () => {
    useStore.getState().newProject("Recovery Test");
    await useStore.getState().saveProjectAs(PROJECT_DIR);
    useStore.getState().insertLibraryComponent("card");
    useStore.getState().clearSelection();
    await useStore.getState().autosave();
    expect(files.has(`${PROJECT_DIR}/.recovery/autosave.json`)).toBe(true);

    // Simulate losing the document (crash) then reopening the project.
    useStore.getState().closeProject();
    await useStore.getState().openProjectDir(PROJECT_DIR);
    expect(useStore.getState().dialogs.recovery).toContain("autosave.json");

    await useStore.getState().restoreRecovery("autosave.json");
    expect(useStore.getState().dialogs.recovery).toBeNull();
    expect(useStore.getState().project!.pages[0]!.root.children.length).toBe(1);
    expect(useStore.getState().dirty).toBe(true);
  });

  it("reports open failures for malformed project files", async () => {
    files.set(`${PROJECT_DIR}/project.json`, {
      path: `${PROJECT_DIR}/project.json`,
      content: "{ not json",
    });
    const result = await useStore.getState().openProjectDir(PROJECT_DIR);
    expect(result.ok).toBe(false);
    expect(result.error).toBeTruthy();
  });

  it("rejects projects newer than the supported schema with a warning", async () => {
    useStore.getState().newProject("Future");
    const future = { ...useStore.getState().project!, schemaVersion: 999 };
    files.set(`${PROJECT_DIR}/project.json`, {
      path: `${PROJECT_DIR}/project.json`,
      content: JSON.stringify(future),
    });
    const result = await useStore.getState().openProjectDir(PROJECT_DIR);
    expect(result.ok).toBe(true);
    // The warning is surfaced through the status message.
    expect(useStore.getState().statusMessage?.text).toContain("newer than this app supports");
  });
});
