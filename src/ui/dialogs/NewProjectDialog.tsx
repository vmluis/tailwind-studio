/** New project dialog. */

import { useState } from "react";
import { useStore } from "../../state/store";
import { Modal } from "./Modal";

export function NewProjectDialog() {
  const open = useStore((s) => s.dialogs.newProject);
  const setDialog = useStore((s) => s.setDialog);
  const newProject = useStore.getState().newProject;
  const [name, setName] = useState("My Site");

  if (!open) return null;

  return (
    <Modal
      title="New project"
      onClose={() => setDialog("newProject", false)}
      footer={
        <>
          <button className="tw-button tw-button-ghost" onClick={() => setDialog("newProject", false)}>
            Cancel
          </button>
          <button
            className="tw-button tw-button-primary"
            onClick={() => {
              newProject(name.trim() || "My Site");
              setDialog("newProject", false);
            }}
          >
            Create project
          </button>
        </>
      }
    >
      <label className="tw-field">
        <span className="tw-field-label">Project name</span>
        <input
          className="tw-input"
          value={name}
          autoFocus
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              newProject(name.trim() || "My Site");
              setDialog("newProject", false);
            }
          }}
        />
      </label>
      <p className="tw-dialog-hint">
        The project starts with a single page. Use File → Save to choose where the <code>.tws</code> project
        directory is created.
      </p>
    </Modal>
  );
}
