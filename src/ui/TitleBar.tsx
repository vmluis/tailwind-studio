/**
 * Title bar — custom overlay title bar matching the macOS traffic lights.
 */

import { useStore } from "../state/store";

export function TitleBar() {
  const project = useStore((s) => s.project);
  const dirty = useStore((s) => s.dirty);

  return (
    <div className="tw-titlebar" data-tauri-drag-region>
      <div className="tw-titlebar-traffic" aria-hidden="true" />
      <div className="tw-titlebar-center">
        <span className="tw-titlebar-name">{project ? project.name : "Tailwind Studio"}</span>
        {dirty ? (
          <span className="tw-titlebar-dirty" title="Unsaved changes">
            • Edited
          </span>
        ) : null}
      </div>
      <div className="tw-titlebar-right" />
    </div>
  );
}
