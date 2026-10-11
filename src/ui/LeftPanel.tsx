/**
 * Left panel — component library (drag to canvas) and document outline.
 */

import { useMemo, useRef, useState } from "react";
import { useStore } from "../state/store";
import { groupedLibrary, searchLibrary } from "../core/components";
import { dragBus } from "../state/dragBus";
import { IconButton, EmptyState } from "./controls";
import { Icons } from "./icons";

export function LeftPanel() {
  const leftTab = useStore((s) => s.leftTab);
  return (
    <div className="tw-panel tw-panel-left">
      <div className="tw-panel-tabs" role="tablist">
        <button
          role="tab"
          aria-selected={leftTab === "library"}
          className={`tw-panel-tab${leftTab === "library" ? " is-active" : ""}`}
          onClick={() => useStore.getState().setUi({ leftTab: "library" })}
        >
          Components
        </button>
        <button
          role="tab"
          aria-selected={leftTab === "outline"}
          className={`tw-panel-tab${leftTab === "outline" ? " is-active" : ""}`}
          onClick={() => useStore.getState().setUi({ leftTab: "outline" })}
        >
          Outline
        </button>
      </div>
      {leftTab === "library" ? <ComponentLibrary /> : <Outline />}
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

      {project && project.components.length > 0 ? (
        <LibraryGroup title="Your Components">
          {project.components.map((def) => (
            <ComponentCard
              key={def.id}
              id={def.id}
              name={def.name}
              hint={`${def.props.length} editable propert${def.props.length === 1 ? "y" : "ies"}`}
              onInsert={() => useStore.getState().insertComponentInstance(def.id)}
            />
          ))}
        </LibraryGroup>
      ) : null}

      {groups.map((g) => (
        <LibraryGroup key={g.group} title={g.group}>
          {g.components.map((c) => (
            <ComponentCard
              key={c.id}
              id={c.id}
              name={c.name}
              hint={c.hint}
              onInsert={() => useStore.getState().insertLibraryComponent(c.id)}
            />
          ))}
          {g.components.length === 0 ? <EmptyState title="No matches" hint="Try a different search term." /> : null}
        </LibraryGroup>
      ))}
    </div>
  );
}

function ComponentCard({
  id,
  name,
  hint,
  onInsert,
}: {
  id: string;
  name: string;
  hint?: string;
  onInsert: () => void;
}) {
  const startRef = useRef<{ x: number; y: number } | null>(null);
  const startedRef = useRef(false);

  return (
    <button
      type="button"
      className="tw-component-card"
      title={hint ? `${name} — ${hint}. Drag to canvas, or click to insert.` : `${name} — drag to canvas, or click to insert.`}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        startRef.current = { x: e.clientX, y: e.clientY };
        startedRef.current = false;
        const onMove = (ev: PointerEvent) => {
          if (!startRef.current) return;
          const dx = ev.clientX - startRef.current.x;
          const dy = ev.clientY - startRef.current.y;
          if (!startedRef.current && Math.hypot(dx, dy) > 6) {
            startedRef.current = true;
            dragBus.start(id);
            cleanup();
          }
        };
        const onUp = () => {
          if (!startedRef.current) onInsert();
          cleanup();
        };
        const cleanup = () => {
          window.removeEventListener("pointermove", onMove);
          window.removeEventListener("pointerup", onUp);
        };
        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", onUp);
      }}
    >
      <span className="tw-component-name">{name}</span>
      {hint ? <span className="tw-component-hint">{hint}</span> : null}
    </button>
  );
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
