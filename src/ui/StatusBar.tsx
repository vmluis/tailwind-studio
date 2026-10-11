/** Status bar — page info, selection summary and diagnostics. */

import { useStore } from "../state/store";
import { Icons } from "./icons";

export function StatusBar() {
  const project = useStore((s) => s.project);
  const page = useStore((s) => s.activePage());
  const selectedIds = useStore((s) => s.selectedIds);
  const statusMessage = useStore((s) => s.statusMessage);
  const lastSavedAt = useStore((s) => s.lastSavedAt);
  const dirty = useStore((s) => s.dirty);

  const elementCount = page ? countElements(page.root) - 1 : 0;

  return (
    <footer className="tw-statusbar">
      <span className="tw-status-item" title={dirty ? "Unsaved changes" : "All changes saved"}>
        <span className={`tw-status-dot${dirty ? " is-dirty" : ""}`} />
        {dirty ? "Unsaved changes" : "Saved"}
        {lastSavedAt && !dirty ? ` · ${new Date(lastSavedAt).toLocaleTimeString()}` : ""}
      </span>
      {page ? (
        <>
          <span className="tw-status-item">
            {page.name} · {elementCount} elements
          </span>
          {page.hidden ? <span className="tw-status-item is-warn">hidden from export</span> : null}
        </>
      ) : null}
      {selectedIds.length > 0 ? (
        <span className="tw-status-item">{selectedIds.length} selected</span>
      ) : null}
      {project ? (
        <span className="tw-status-item">
          {project.pages.length} pages · {project.assets.length} assets · {project.components.length} components
        </span>
      ) : null}
      <span className="tw-status-spacer" />
      {statusMessage ? (
        <span className={`tw-status-item is-${statusMessage.kind}`} role="status">
          {statusMessage.kind === "error" ? <Icons.X /> : null}
          {statusMessage.text}
        </span>
      ) : null}
    </footer>
  );
}

function countElements(node: import("../core/types").EditorNode): number {
  let count = 1;
  for (const child of node.children) count += countElements(child);
  return count;
}
