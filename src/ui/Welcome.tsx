/**
 * Welcome screen — shown when no project is open.
 */

import { useState } from "react";
import { useStore } from "../state/store";
import { open } from "@tauri-apps/plugin-dialog";
import { Icons } from "./icons";

export function Welcome() {
  const project = useStore((s) => s.project);
  const [name, setName] = useState("My Site");

  if (project) return null;

  const onOpen = async (): Promise<void> => {
    const dir = await open({ directory: true, title: "Open a Tailwind Studio project" });
    if (typeof dir !== "string") return;
    const result = await useStore.getState().openProjectDir(dir);
    if (!result.ok) useStore.getState().setStatus(result.error ?? "Could not open project.", "error");
  };

  return (
    <div className="tw-welcome">
      <div className="tw-welcome-card">
        <div className="tw-welcome-brand">
          <span className="tw-welcome-mark">TW</span>
          <div>
            <h1 className="tw-welcome-title">Tailwind Studio</h1>
            <p className="tw-welcome-sub">A visual website builder powered by Tailwind CSS</p>
          </div>
        </div>

        <div className="tw-welcome-section">
          <label className="tw-field">
            <span className="tw-field-label">Project name</span>
            <input
              className="tw-input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") useStore.getState().newProject(name.trim() || "My Site");
              }}
            />
          </label>
          <div className="tw-welcome-actions">
            <button
              className="tw-button tw-button-primary"
              onClick={() => useStore.getState().newProject(name.trim() || "My Site")}
            >
              <Icons.Plus />
              Create project
            </button>
            <button className="tw-button" onClick={onOpen}>
              <Icons.Folder />
              Open project…
            </button>
            <button className="tw-button tw-button-ghost" onClick={() => useStore.getState().setDialog("import", true)}>
              <Icons.Import />
              Import HTML site…
            </button>
          </div>
        </div>

        <div className="tw-welcome-note">
          Projects are saved as a <code>.tws</code> directory containing <code>project.json</code> and an
          <code> assets/</code> folder. Export produces a standard static website with compiled Tailwind CSS.
        </div>
      </div>
    </div>
  );
}
