/** Component import/export dialog (.twcomp files). */

import { useState } from "react";
import { useStore } from "../../state/store";
import { Modal } from "./Modal";
import { Icons } from "../icons";

export function ComponentExportDialog() {
  const open_ = useStore((s) => s.dialogs.componentExport);
  const project = useStore((s) => s.project);
  const [selected, setSelected] = useState<string[]>([]);

  if (!open_ || !project) return null;

  const toggle = (id: string): void =>
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  return (
    <Modal
      title="Components"
      onClose={() => useStore.getState().setDialog("componentExport", false)}
      footer={
        <>
          <button
            className="tw-button"
            onClick={() => void useStore.getState().importComponentFile()}
            title="Import a .twcomp file"
          >
            <Icons.Import />
            Import…
          </button>
          <button
            className="tw-button tw-button-primary"
            disabled={selected.length === 0}
            onClick={() => {
              void useStore.getState().exportComponentFile(selected);
              useStore.getState().setDialog("componentExport", false);
            }}
          >
            <Icons.Export />
            Export {selected.length > 0 ? `(${selected.length})` : ""}
          </button>
        </>
      }
    >
      <p className="tw-dialog-hint">
        Export reusable components as <code>.twcomp</code> files to share between projects, or import
        components created elsewhere. Duplicate names are renamed automatically.
      </p>
      {project.components.length === 0 ? (
        <p className="tw-dialog-hint">This project has no components yet.</p>
      ) : (
        <div className="tw-dialog-list">
          {project.components.map((def) => (
            <label key={def.id} className="tw-dialog-row tw-checkbox-row">
              <input
                type="checkbox"
                checked={selected.includes(def.id)}
                onChange={() => toggle(def.id)}
              />
              <span>{def.name}</span>
              <span className="tw-dialog-row-meta">{def.props.length} propert{def.props.length === 1 ? "y" : "ies"}</span>
            </label>
          ))}
        </div>
      )}
    </Modal>
  );
}
