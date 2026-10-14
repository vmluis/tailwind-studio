/**
 * Left panel — component library (drag to canvas) and document outline.
 */

import { useEffect, useMemo, useState } from "react";
import { useStore } from "../state/store";
import { groupedLibrary, searchLibrary } from "../core/components";
import { IconButton, EmptyState } from "./controls";
import { Icons } from "./icons";
import { FilesPanel, LibraryFavorites } from "./FilesPanel";
import { dragBus, useLibraryDrag } from "../state/dragBus";
import { nestingViolation } from "../core/tree";
import { containsNode, isElementNode, walkTree, type EditorNode } from "../core/types";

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
  // Capture the pointer so move/up keep arriving here even when the cursor is
  // over the canvas iframe — otherwise the iframe swallows the pointerup and
  // drops never complete (drag appears stuck).
  try {
    e.currentTarget.setPointerCapture(e.pointerId);
  } catch {
    // Capture is best-effort (engines without Pointer Events).
  }
  const onMove = (ev: PointerEvent): void => {
    if (!started && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) > 6) {
      started = true;
      dragBus.start(id, kind);
      cleanup();
    }
  };
  const onUp = (): void => {
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // already released
    }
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

/**
 * Abre el diálogo in-app para crear un componente reutilizable a partir de un
 * elemento. Compartido por el botón de la cabecera del outline y por la
 * acción de cada fila, para que ambos se comporten igual.
 */
function requestCreateComponent(node: EditorNode): void {
  const fallback = node.label ?? node.tag ?? "My Component";
  useStore.getState().requestPrompt({
    title: "New component",
    message: "The selection becomes a reusable component instance.",
    defaultValue: fallback,
    confirmLabel: "Create",
    onAccept: (name) => {
      useStore.getState().createComponentFromSelection(name);
    },
  });
}

function Outline() {
  const page = useStore((s) => s.activePage());
  const selectedIds = useStore((s) => s.selectedIds);
  const selectedNode = useStore((s) => s.selectedNode());
  const query = useStore((s) => s.outlineQuery);
  const outlineDrag = useLibraryDrag();

  if (!page) return <EmptyState title="No page" />;

  const q = query.trim().toLowerCase();
  const matches = (name: string) => q === "" || name.toLowerCase().includes(q);

  // El botón solo tiene sentido con un elemento seleccionado: el store también
  // acepta selección múltiple (la envuelve en un <div> como raíz de instancia).
  const canCreateComponent =
    selectedIds.length > 0 && !!selectedNode && isElementNode(selectedNode);
  const createComponent = (): void => {
    if (!canCreateComponent || !selectedNode) return;
    requestCreateComponent(selectedNode);
  };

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
        <IconButton
          title="Create a reusable component from the selected element"
          onClick={createComponent}
          disabled={!canCreateComponent}
        >
          <Icons.Plus />
        </IconButton>
      </div>
      <OutlineTree node={page.root} depth={0} selectedIds={selectedIds} matches={matches} parentId={null} />
      <OutlineDragLayer active={outlineDrag?.kind === "outline"} sourceId={outlineDrag?.componentId ?? null} />
    </div>
  );
}

/** Pointer-captured drag layer for outline reordering / re-parenting. */
function OutlineDragLayer({ active, sourceId }: { active: boolean; sourceId: string | null }) {
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const [target, setTarget] = useState<{
    nodeId: string;
    position: "before" | "after" | "inside";
    rect: DOMRect;
    valid: boolean;
  } | null>(null);
  const page = useStore((s) => s.activePage());

  useEffect(() => {
    if (!active || !sourceId) {
      setPos(null);
      setTarget(null);
      return;
    }
    const onMove = (e: PointerEvent): void => {
      setPos({ x: e.clientX, y: e.clientY });
      const el = document.elementFromPoint(e.clientX, e.clientY);
      const row = el?.closest(".tw-outline-row") as HTMLElement | null;
      if (!row) {
        setTarget(null);
        return;
      }
      const nodeId = row.dataset["nodeId"];
      if (!nodeId || nodeId === sourceId) {
        setTarget(null);
        return;
      }
      const rect = row.getBoundingClientRect();
      const y = e.clientY - rect.top;
      // Drop zones: containers keep a middle "inside" band; leaf rows split
      // top/bottom halves (a 20px row can't offer usable thirds).
      let position: "before" | "after" | "inside";
      if (rect.height < 40 && !isContainerTag(row.dataset["tag"] ?? "")) {
        position = y < rect.height / 2 ? "before" : "after";
      } else {
        const edge = Math.min(10, rect.height * 0.3);
        if (y < edge) position = "before";
        else if (y > rect.height - edge) position = "after";
        else position = "inside";
      }
      // Validate against the current tree (content model + cycles).
      const state = useStore.getState();
      const current = state.activePage();
      let valid = false;
      if (current) {
        const source = findNodeById(current.root, sourceId);
        const dest = findNodeById(current.root, nodeId);
        if (source && dest) {
          if (position === "inside") {
            valid = canNest(dest, source);
          } else {
            const parent = dest ? findParentOfNode(current.root, dest) : null;
            valid = !!parent && parent.id !== source.id && !containsNode(source, parent) && canNest(parent, source);
          }
        }
      }
      setTarget({ nodeId, position, rect, valid });
    };
    const onUp = (): void => {
      const state = useStore.getState();
      if (target && target.valid) {
        const current = state.activePage();
        if (current) {
          const dest = findNodeById(current.root, target.nodeId);
          if (dest) {
            if (target.position === "inside") {
              state.moveNodeTo(sourceId, dest.id, { kind: "append" });
            } else {
              const parent = findParentOfNode(current.root, dest);
              if (parent) {
                state.moveNodeTo(sourceId, parent.id, {
                  kind: target.position,
                  refId: dest.id,
                });
              }
            }
          }
        }
      }
      setPos(null);
      setTarget(null);
      dragBus.stop();
    };
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === "Escape") {
        setPos(null);
        setTarget(null);
        dragBus.stop();
      }
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("keydown", onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, sourceId, target]);

  if (!active || !pos) return null;

  const indicator = target
    ? target.position === "inside"
      ? { top: target.rect.top, left: target.rect.left, width: target.rect.width, height: target.rect.height }
      : {
          top: target.position === "before" ? target.rect.top : target.rect.bottom,
          left: target.rect.left,
          width: target.rect.width,
          height: 0,
        }
    : null;

  return (
    <>
      {indicator ? (
        <div
          className={`tw-outline-drop${target && !target.valid ? " is-invalid" : ""}${
            target?.position === "inside" ? " is-inside" : ""
          }`}
          style={{
            top: indicator.top,
            left: indicator.left,
            width: indicator.width,
            height: indicator.height,
          }}
        />
      ) : null}
      <div className="tw-outline-drag-label" style={{ left: pos.x + 12, top: pos.y + 12 }}>
        {sourceId && page ? labelFor(page.root, sourceId) : "element"}
      </div>
    </>
  );
}

const OUTLINE_CONTAINER_TAGS = new Set([
  "div", "section", "main", "header", "footer", "article", "aside", "nav",
  "ul", "ol", "form", "figure", "td", "th", "li", "details", "summary",
  "template", "body", "dl", "table", "thead", "tbody", "tfoot", "tr", "fieldset",
]);

function isContainerTag(tag: string): boolean {
  return OUTLINE_CONTAINER_TAGS.has(tag);
}

function labelFor(root: EditorNode, id: string): string {
  const node = findNodeById(root, id);
  return node?.label || node?.tag || "element";
}

function findNodeById(root: EditorNode, id: string): EditorNode | null {
  let found: EditorNode | null = null;
  walkTree(root, (n) => {
    if (n.id === id) found = n;
  });
  return found;
}

function findParentOfNode(root: EditorNode, node: EditorNode): EditorNode | null {
  let parent: EditorNode | null = null;
  walkTree(root, (n) => {
    for (const c of n.children) {
      if (c.id === node.id) parent = n;
    }
  });
  return parent;
}

/** Content-model-aware nesting check (mirrors tree.canDropInto). */
function canNest(parent: EditorNode, child: EditorNode): boolean {
  if (containsNode(child, parent)) return false;
  const tops = child.tag === "body" ? child.children : [child];
  return tops.every((t) => nestingViolation(parent.tag, t.tag) === null);
}

/** Starts a pointer-captured outline drag from a row. */
function startOutlineDrag(e: React.PointerEvent, id: string): void {
  if (e.button !== 0) return;
  const start = { x: e.clientX, y: e.clientY };
  let started = false;
  try {
    e.currentTarget.setPointerCapture(e.pointerId);
  } catch {
    // best effort
  }
  const onMove = (ev: PointerEvent): void => {
    if (!started && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) > 6) {
      started = true;
      dragBus.start(id, "outline");
      cleanup();
    }
  };
  const onUp = (): void => {
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // already released
    }
    cleanup();
  };
  const cleanup = (): void => {
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
  };
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
}

function OutlineTree({
  node,
  depth,
  selectedIds,
  matches,
  parentId,
  siblingIndex = 0,
  siblingCount = 1,
}: {
  node: import("../core/types").EditorNode;
  depth: number;
  selectedIds: string[];
  matches: (name: string) => boolean;
  parentId: string | null;
  /** Position among siblings, for the reorder arrows. */
  siblingIndex?: number;
  siblingCount?: number;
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
        data-node-id={node.id}
        data-tag={node.tag}
        onPointerDown={(e) => {
          // Drag from the row background (not from the twisty or actions).
          const target = e.target as HTMLElement;
          // Never start a drag from the row's controls — pointer capture would
          // retarget the click and the control's action would never fire.
          // The twisty is a role=button span, so match both.
          if (target.closest("button") || target.closest('[role="button"]')) return;
          startOutlineDrag(e, node.id);
        }}
        onClick={(e) => {
          useStore.getState().select([node.id], e.shiftKey || e.metaKey ? "toggle" : "replace");
        }}
        onDoubleClick={() => {
          if (node.tag !== "body") {
            // Diálogo in-app (window.prompt no funciona en el webview de
            // Tauri). allowEmpty permite borrar la etiqueta con un nombre
            // vacío, igual que hacía el prompt nativo.
            useStore.getState().requestPrompt({
              title: "Element label",
              message: "Shown in the outline. Leave it empty to remove the label.",
              defaultValue: node.label ?? "",
              confirmLabel: "Save",
              allowEmpty: true,
              onAccept: (name) => useStore.getState().setLabel(node.id, name),
            });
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
            <IconButton
              title="Create component from this element"
              onClick={() => {
                // La acción trabaja sobre la selección del store: primero
                // seleccionamos esta fila (igual que Duplicar/Borrar).
                useStore.getState().select([node.id]);
                requestCreateComponent(node);
              }}
            >
              <Icons.Plus />
            </IconButton>
            <IconButton
              title="Move up"
              disabled={siblingIndex <= 0}
              onClick={() => useStore.getState().moveSibling(node.id, "up")}
            >
              <Icons.ArrowUp />
            </IconButton>
            <IconButton
              title="Move down"
              disabled={siblingIndex >= siblingCount - 1}
              onClick={() => useStore.getState().moveSibling(node.id, "down")}
            >
              <Icons.ArrowDown />
            </IconButton>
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
        ? node.children.filter(isElementNode).map((child, index, all) => (
            <OutlineTree
              key={child.id}
              node={child}
              depth={depth + 1}
              selectedIds={selectedIds}
              matches={matches}
              parentId={node.id}
              siblingIndex={index}
              siblingCount={all.length}
            />
          ))
        : null}
    </div>
  );
}

function subtreeMatches(node: import("../core/types").EditorNode, matches: (name: string) => boolean): boolean {
  if (matches(node.label || node.tag)) return true;
  return node.children.some((c) => subtreeMatches(c, matches));
}
