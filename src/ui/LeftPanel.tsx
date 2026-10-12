/**
 * Left panel — component library (drag to canvas) and document outline.
 */

import { useMemo, useState } from "react";
import { useStore } from "../state/store";
import { groupedLibrary, searchLibrary } from "../core/components";
import { dragBus } from "../state/dragBus";
import { IconButton, EmptyState } from "./controls";
import { Icons } from "./icons";
import { FilesPanel, LibraryFavorites } from "./FilesPanel";

export function LeftPanel() {
  const leftTab = useStore((s) => s.leftTab);
  return (
    <div className="tw-panel tw-panel-left">
      <div className="tw-panel-tabs" role="tablist">
        {(["library", "outline", "files"] as const).map((tab) => (
          <button
            key={tab}
            role="tab"
            aria-selected={leftTab === tab}
            className={`tw-panel-tab${leftTab === tab ? " is-active" : ""}`}
            onClick={() => useStore.getState().setUi({ leftTab: tab })}
          >
            {tab === "library" ? "Components" : tab === "outline" ? "Outline" : "Files"}
          </button>
        ))}
      </div>
      {leftTab === "library" ? <ComponentLibrary /> : leftTab === "outline" ? <Outline /> : <FilesPanel />}
    </div>
  );
}

// ---------------------------------------------------------------------------

function ComponentLibrary() {
  const query = useStore((s) => s.libraryQuery);
  const project = useStore((s) => s.project);

  const groups = useMemo(() => {
    if (query.trim()) {
      return [{ group: "Results", components: searchLibrary(query) }];
    }
    return groupedLibrary();
  }, [query]);

  return (
    <div className="tw-library">
      <div className="tw-library-search">
        <Icons.Search />
        <input
          className="tw-input tw-input-search"
          placeholder="Search components"
          value={query}
          onChange={(e) => useStore.getState().setUi({ libraryQuery: e.target.value })}
          onKeyDown={(e) => e.stopPropagation()}
          aria-label="Search components"
        />
      </div>

      <LibraryFavorites />

      {project && project.components.length > 0 ? (
        <LibraryGroup title="Your Components">
          {project.components.map((def) => (
            <div className="tw-component-card" key={def.id}>
              <button
                type="button"
                className="tw-component-main"
                title={`${def.name} — drag to canvas, or click to insert`}
                onPointerDown={(e) => startLibraryDrag(e, def.id, "user")}
              >
                <span className="tw-component-name">{def.name}</span>
                <span className="tw-component-hint">
                  {def.props.length} editable propert{def.props.length === 1 ? "y" : "ies"}
                </span>
              </button>
            </div>
          ))}
        </LibraryGroup>
      ) : null}

      {groups.map((g) => (
        <LibraryGroup key={g.group} title={g.group}>
          {g.components.map((c) => (
            <div className="tw-component-card" key={c.id}>
              <button
                type="button"
                className="tw-component-main"
                title={c.hint ? `${c.name} — ${c.hint}. Drag to canvas, or click to insert.` : `${c.name} — drag to canvas, or click to insert.`}
                onPointerDown={(e) => startLibraryDrag(e, c.id)}
              >
                <span className="tw-component-name">{c.name}</span>
                {c.hint ? <span className="tw-component-hint">{c.hint}</span> : null}
              </button>
              <button
                type="button"
                className={`tw-fav${useStore.getState().favorites.includes(c.id) ? " is-on" : ""}`}
                title="Favorite"
                onClick={() => useStore.getState().toggleFavorite(c.id)}
              >
                ★
              </button>
            </div>
          ))}
          {g.components.length === 0 ? <EmptyState title="No matches" hint="Try a different search term." /> : null}
        </LibraryGroup>
      ))}
    </div>
  );
}

/** Pointer-based drag-or-click insertion for a library component. */
function startLibraryDrag(e: React.PointerEvent, id: string, kind: "builtin" | "user" = "builtin"): void {
  if (e.button !== 0) return;
  const start = { x: e.clientX, y: e.clientY };
  let started = false;
  const onMove = (ev: PointerEvent): void => {
    if (!started && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) > 6) {
      started = true;
      dragBus.start(id, kind);
      cleanup();
    }
  };
  const onUp = (): void => {
    if (started) {
      cleanup();
      return;
    }
    // Click (no drag): insert at the current selection. User components
    // insert an *instance*; built-ins insert their HTML template.
    if (kind === "user") useStore.getState().insertComponentInstance(id);
    else useStore.getState().insertLibraryComponent(id);
    cleanup();
  };
  const cleanup = (): void => {
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
  };
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
}

function LibraryGroup({ title, children }: { title: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(true);
  return (
    <div className="tw-library-group">
      <button className="tw-library-group-title" onClick={() => setOpen(!open)} aria-expanded={open}>
        <Icons.Chevron open={open} />
        {title}
      </button>
      {open ? <div className="tw-library-group-body">{children}</div> : null}
    </div>
  );
}

// ---------------------------------------------------------------------------

function Outline() {
  const page = useStore((s) => s.activePage());
  const selectedIds = useStore((s) => s.selectedIds);
  const query = useStore((s) => s.outlineQuery);

  if (!page) return <EmptyState title="No page" />;

  const q = query.trim().toLowerCase();
  const matches = (name: string) => q === "" || name.toLowerCase().includes(q);

  return (
    <div className="tw-outline">
      <div className="tw-outline-search">
        <Icons.Search />
        <input
          className="tw-input tw-input-search"
          placeholder="Search elements"
          value={query}
          onChange={(e) => useStore.getState().setUi({ outlineQuery: e.target.value })}
          onKeyDown={(e) => e.stopPropagation()}
          aria-label="Search elements"
        />
      </div>
      <OutlineTree node={page.root} depth={0} selectedIds={selectedIds} matches={matches} parentId={null} />
    </div>
  );
}

function OutlineTree({
  node,
  depth,
  selectedIds,
  matches,
  parentId,
}: {
  node: import("../core/types").EditorNode;
  depth: number;
  selectedIds: string[];
  matches: (name: string) => boolean;
  parentId: string | null;
}) {
  if (node.tag === "#text" || node.tag === "#comment" || node.tag === "#raw") return null;
  const label = node.label || node.tag;
  if (depth > 0 && !matches(label) && !node.children.some((c) => matches(c.label || c.tag))) {
    // still render if a descendant matches
    const hasMatch = subtreeMatches(node, matches);
    if (!hasMatch) return null;
  }
  const [open, setOpen] = useState(depth < 3);
  const selected = selectedIds.includes(node.id);

  return (
    <div className="tw-outline-node" data-selected={selected}>
      <div
        className="tw-outline-row"
        style={{ paddingLeft: 8 + depth * 12 }}
        draggable
        onDragStart={(e) => {
          e.dataTransfer.setData("text/plain", node.id);
          e.dataTransfer.effectAllowed = "move";
        }}
        onDragOver={(e) => {
          if (node.tag !== "body") {
            e.preventDefault();
            e.dataTransfer.dropEffect = "move";
          }
        }}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          const sourceId = e.dataTransfer.getData("text/plain");
          if (!sourceId || sourceId === node.id) return;
          const isContainer = CONTAINER_TAGS.has(node.tag);
          if (isContainer) {
            useStore.getState().moveNodeTo(sourceId, node.id, { kind: "append" });
          } else if (parentId) {
            useStore.getState().moveNodeTo(sourceId, parentId, { kind: "after", refId: node.id });
          }
        }}
        onClick={(e) => {
          useStore.getState().select([node.id], e.shiftKey || e.metaKey ? "toggle" : "replace");
        }}
        onDoubleClick={() => {
          if (node.tag !== "body") {
            const name = window.prompt("Label this element (shown in the outline):", node.label ?? "");
            if (name !== null) useStore.getState().setLabel(node.id, name);
          }
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          useStore.getState().select([node.id]);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            useStore.getState().select([node.id]);
          }
          if (e.key === "Backspace" || e.key === "Delete") {
            useStore.getState().select([node.id]);
            useStore.getState().deleteSelected();
          }
        }}
        role="treeitem"
        aria-selected={selected}
        aria-expanded={open}
        tabIndex={0}
      >
        {node.children.some((c) => c.tag !== "#text" && c.tag !== "#comment") ? (
          <span
            className="tw-outline-twisty"
            onClick={(e) => {
              e.stopPropagation();
              setOpen(!open);
            }}
            role="button"
            aria-label={open ? "Collapse" : "Expand"}
          >
            <Icons.Chevron open={open} />
          </span>
        ) : (
          <span className="tw-outline-twisty" />
        )}
        <span className="tw-outline-tag">{label}</span>
        {node.componentInstanceId ? (
          <span className="tw-outline-badge" title="Reusable component instance">
            component
          </span>
        ) : null}
        {node.locked ? (
          <span className="tw-outline-badge" title="Locked">
            locked
          </span>
        ) : null}
        {parentId === null ? null : (
          <span className="tw-outline-actions">
            <IconButton title="Duplicate" onClick={() => {
              useStore.getState().select([node.id]);
              useStore.getState().duplicateSelected();
            }}>
              <Icons.Copy />
            </IconButton>
            <IconButton title="Delete" onClick={() => {
              useStore.getState().select([node.id]);
              useStore.getState().deleteSelected();
            }}>
              <Icons.Trash />
            </IconButton>
          </span>
        )}
      </div>
      {open
        ? node.children.map((child) => (
            <OutlineTree
              key={child.id}
              node={child}
              depth={depth + 1}
              selectedIds={selectedIds}
              matches={matches}
              parentId={node.id}
            />
          ))
        : null}
    </div>
  );
}

const CONTAINER_TAGS = new Set([
  "div", "section", "main", "header", "footer", "article", "aside", "nav",
  "ul", "ol", "form", "figure", "td", "th", "li", "details", "summary",
  "template", "body", "dl", "table", "thead", "tbody", "tfoot", "tr", "fieldset",
]);

function subtreeMatches(node: import("../core/types").EditorNode, matches: (name: string) => boolean): boolean {
  if (matches(node.label || node.tag)) return true;
  return node.children.some((c) => subtreeMatches(c, matches));
}
