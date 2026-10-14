/** Command palette (Cmd+K) — searchable commands. */

import { useEffect, useMemo, useRef, useState } from "react";
import type { AppState } from "../../state/store";
import { useStore } from "../../state/store";
import { BUILTIN_COMPONENTS } from "../../core/components";

interface Command {
  id: string;
  title: string;
  section: string;
  run: () => void;
}

/** Fuzzy subsequence match with a score (higher is better). */
function fuzzyScore(query: string, text: string): number {
  if (query === "") return 1;
  const q = query.toLowerCase();
  const t = text.toLowerCase();
  if (t.includes(q)) return 100 - t.indexOf(q);
  let ti = 0;
  let score = 0;
  for (const ch of q) {
    const found = t.indexOf(ch, ti);
    if (found === -1) return 0;
    score += 10 - Math.min(9, found - ti);
    ti = found + 1;
  }
  return score;
}

export function CommandPalette() {
  const open_ = useStore((s) => s.dialogs.commandPalette);
  const project = useStore((s) => s.project);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const commands = useMemo<Command[]>(() => {
    const s = (): AppState => useStore.getState();
    const list: Command[] = [
      { id: "new-project", title: "New Project…", section: "Project", run: () => s().setDialog("newProject", true) },
      { id: "open-project", title: "Open Project…", section: "Project", run: () => s().setUi({ statusMessage: { text: "Use File → Open in the app menu", kind: "info", at: Date.now() } }) },
      { id: "save", title: "Save Project", section: "Project", run: () => void s().saveProject() },
      { id: "export", title: "Export Website…", section: "Project", run: () => s().setDialog("export", true) },
      { id: "import", title: "Import HTML Site…", section: "Project", run: () => s().setDialog("import", true) },
      { id: "settings", title: "Project Settings & Design Tokens…", section: "Project", run: () => s().setDialog("settings", true) },
      { id: "check-issues", title: "Check for Issues…", section: "Project", run: () => s().setDialog("issues", true) },
      { id: "undo", title: "Undo", section: "Edit", run: () => s().undo() },
      { id: "redo", title: "Redo", section: "Edit", run: () => s().redo() },
      { id: "duplicate", title: "Duplicate Selection", section: "Edit", run: () => s().duplicateSelected() },
      { id: "delete", title: "Delete Selection", section: "Edit", run: () => s().deleteSelected() },
      { id: "copy", title: "Copy Selection", section: "Edit", run: () => s().copySelection() },
      { id: "paste", title: "Paste", section: "Edit", run: () => s().paste() },
      { id: "select-parent", title: "Select Parent", section: "Edit", run: () => s().selectParent() },
      {
        id: "make-component",
        title: "Create Component from Selection…",
        section: "Edit",
        run: () => {
          const selected = s().selectedNode();
          s().requestPrompt({
            title: "New component",
            message: "The selection becomes a reusable component instance.",
            defaultValue: selected?.label ?? selected?.tag ?? "My Component",
            confirmLabel: "Create",
            onAccept: (name) => s().createComponentFromSelection(name),
          });
        },
      },
      { id: "toggle-left", title: "Toggle Left Panel", section: "View", run: () => s().togglePanel("left") },
      { id: "toggle-right", title: "Toggle Right Panel", section: "View", run: () => s().togglePanel("right") },
      { id: "toggle-code", title: "Toggle Code Panel", section: "View", run: () => s().togglePanel("code") },
      { id: "device-desktop", title: "Desktop Viewport", section: "View", run: () => s().setViewport({ mode: "desktop", width: 1280, height: 800 }) },
      { id: "device-tablet", title: "Tablet Viewport", section: "View", run: () => s().setViewport({ mode: "tablet", width: 834, height: 1112 }) },
      { id: "device-mobile", title: "Mobile Viewport", section: "View", run: () => s().setViewport({ mode: "mobile", width: 390, height: 844 }) },
      { id: "zoom-reset", title: "Reset Zoom", section: "View", run: () => s().setZoom(1) },
      { id: "preview", title: "Toggle Preview Mode", section: "View", run: () => s().setPreviewMode(!s().previewMode) },
      { id: "appearance", title: "Toggle Appearance (light/dark)", section: "View", run: () => s().setUi({ appearance: s().appearance === "dark" ? "light" : "dark" }) },
      { id: "tab-outline", title: "Show Outline Tab", section: "View", run: () => s().setUi({ leftTab: "outline" }) },
      { id: "tab-library", title: "Show Components Tab", section: "View", run: () => s().setUi({ leftTab: "library" }) },
      { id: "tab-files", title: "Show Project Files Tab", section: "View", run: () => s().setUi({ leftTab: "files" }) },
    ];
    for (const c of BUILTIN_COMPONENTS) {
      list.push({
        id: `insert-${c.id}`,
        title: `Insert: ${c.name}`,
        section: "Insert",
        run: () => s().insertLibraryComponent(c.id),
      });
    }
    return list;
  }, [project]);

  const results = useMemo(() => {
    const scored = commands
      .map((c) => ({ c, score: fuzzyScore(query, `${c.section} ${c.title}`) }))
      .filter((r) => r.score > 0)
      .sort((a, b) => b.score - a.score);
    return scored.slice(0, 40).map((r) => r.c);
  }, [commands, query]);

  useEffect(() => {
    if (open_) {
      setQuery("");
      setActive(0);
      inputRef.current?.focus();
    }
  }, [open_]);

  if (!open_) return null;

  const runAt = (index: number): void => {
    const cmd = results[index];
    if (!cmd) return;
    useStore.getState().setDialog("commandPalette", false);
    cmd.run();
  };

  return (
    <div
      className="tw-modal-backdrop"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) useStore.getState().setDialog("commandPalette", false);
      }}
    >
      <div className="tw-palette" role="dialog" aria-modal="true" aria-label="Command palette">
        <input
          ref={inputRef}
          className="tw-input tw-palette-input"
          placeholder="Type a command or component…"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActive((a) => Math.min(results.length - 1, a + 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((a) => Math.max(0, a - 1));
            } else if (e.key === "Enter") {
              e.preventDefault();
              runAt(active);
            } else if (e.key === "Escape") {
              e.preventDefault();
              useStore.getState().setDialog("commandPalette", false);
            }
            e.stopPropagation();
          }}
        />
        <div className="tw-palette-results" role="listbox">
          {results.length === 0 ? <div className="tw-empty">No matching commands</div> : null}
          {results.map((cmd, i) => (
            <button
              key={cmd.id}
              className={`tw-palette-item${i === active ? " is-active" : ""}`}
              onMouseEnter={() => setActive(i)}
              onClick={() => runAt(i)}
              role="option"
              aria-selected={i === active}
            >
              <span className="tw-palette-section">{cmd.section}</span>
              <span className="tw-palette-title">{cmd.title}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
