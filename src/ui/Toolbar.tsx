/**
 * Toolbar — project actions, device presets, zoom and appearance.
 */

import { useStore, DEVICE_PRESETS } from "../state/store";
import { IconButton, Segmented } from "./controls";
import { Icons } from "./icons";
import { open } from "@tauri-apps/plugin-dialog";
import { useMemo } from "react";
import { checkProject, summarize } from "../core/issues";

export function Toolbar() {
  const project = useStore((s) => s.project);
  const viewport = useStore((s) => s.viewport);
  const zoom = useStore((s) => s.zoom);
  const appearance = useStore((s) => s.appearance);
  const previewMode = useStore((s) => s.previewMode);
  const canvasBoxModel = useStore((s) => s.canvasBoxModel);
  const previewActive = useStore((s) => s.previewActive);
  const issueBadge = useMemo(
    () => (project ? summarize(checkProject(project)) : null),
    [project],
  );

  const onSave = async (): Promise<void> => {
    const state = useStore.getState();
    if (!state.project) return;
    if (state.projectDir) {
      await state.saveProject();
    } else {
      await chooseLocationAndSave();
    }
  };

  const chooseLocationAndSave = async (): Promise<void> => {
    const state = useStore.getState();
    if (!state.project) return;
    const dir = await open({ directory: true, title: `Save “${state.project.name}” project to…` });
    if (typeof dir !== "string") return;
    // Append .tws convention if the chosen folder is not already a project dir.
    const projectDir = dir.endsWith(".tws") ? dir : `${dir}/${state.project.name.replace(/[^\w-]+/g, "-")}.tws`;
    await state.saveProjectAs(projectDir);
  };

  const onOpen = async (): Promise<void> => {
    const dir = await open({ directory: true, title: "Open a Tailwind Studio project", multiple: false });
    if (typeof dir !== "string") return;
    const result = await useStore.getState().openProjectDir(dir);
    if (!result.ok) useStore.getState().setStatus(result.error ?? "Could not open project.", "error");
  };

  return (
    <div className="tw-toolbar">
      <div className="tw-toolbar-group">
        <button className="tw-button" onClick={() => useStore.getState().setDialog("newProject", true)} title="Create a new project (Cmd+N)">
          <Icons.Plus />
          New
        </button>
        <button className="tw-button" onClick={onOpen} title="Open project (Cmd+O)">
          <Icons.Folder />
          Open
        </button>
        <button className="tw-button" onClick={onSave} disabled={!project || !useStore.getState().dirty} title="Save project (Cmd+S)">
          <Icons.Save />
          Save
        </button>
      </div>

      <button
        className={`tw-button${previewMode ? " tw-button-primary" : ""}`}
        onClick={() => useStore.getState().setPreviewMode(!previewMode)}
        title="Preview mode: links and scripts are live, editing is paused (Cmd+Shift+P)"
      >
        <Icons.Eye />
        {previewMode ? "Previewing" : "Preview"}
      </button>

      <button
        className={`tw-button${canvasBoxModel ? " tw-button-primary" : ""}`}
        onClick={() => useStore.setState({ canvasBoxModel: !canvasBoxModel })}
        title="Show the box model (margins, paddings) when hovering elements"
      >
        <Icons.Eye />
        Box model
      </button>

      <button
        className="tw-button"
        onClick={() => void useStore.getState().startBrowserPreview()}
        disabled={!project}
        title={
          previewActive
            ? "Preview is live — edits reload automatically. Click to open the CURRENT page (no server restart)."
            : "Build the project, serve it locally and open it in your default browser"
        }
      >
        <Icons.Desktop />
        {previewActive ? "Preview live" : "Open in browser"}
      </button>
      {previewActive ? (
        <button
          className="tw-button tw-button-ghost"
          onClick={() => void useStore.getState().stopBrowserPreview()}
          title="Stop the preview server"
        >
          Stop
        </button>
      ) : null}

      <div className="tw-toolbar-sep" />

      <Segmented
        value={viewport.mode}
        onChange={(mode) => {
          const preset = DEVICE_PRESETS.find((d) => d.mode === mode);
          if (preset) useStore.getState().setViewport(preset);
        }}
        options={[
          { value: "desktop", label: "Desktop", title: "Desktop viewport (1280px)" },
          { value: "tablet", label: "Tablet", title: "Tablet viewport (834px)" },
          { value: "mobile", label: "Mobile", title: "Mobile viewport (390px)" },
        ]}
      />

      <div className="tw-toolbar-zoom">
        <IconButton title="Zoom out" onClick={() => useStore.getState().setZoom(zoom - 0.1)}>
          <span className="tw-zoom-minus" />
        </IconButton>
        <span className="tw-zoom-value" title="Reset zoom" onClick={() => useStore.getState().setZoom(1)}>
          {Math.round(zoom * 100)}%
        </span>
        <IconButton title="Zoom in" onClick={() => useStore.getState().setZoom(zoom + 0.1)}>
          <Icons.Plus />
        </IconButton>
      </div>

      <button
        className="tw-button"
        onClick={() => useStore.getState().setViewport({ ...viewport, width: viewport.mode === "custom" ? viewport.width : 1024, mode: "custom", height: Math.round(viewport.height) })}
        title="Toggle responsive width (drag the canvas edge to resize)"
      >
        {viewport.width}px
      </button>

      <div className="tw-toolbar-spacer" />

      <IconButton
        title={
          appearance === "dark"
            ? "Switch to light mode (app and canvas preview)"
            : "Switch to dark mode (app and canvas preview)"
        }
        onClick={() => {
          // Un solo toggle visible: cambia la apariencia de la app Y el
          // preview del lienzo, que es lo que el usuario espera del botón.
          const dark = appearance !== "dark";
          useStore.getState().setUi({ appearance: dark ? "dark" : "light", previewDark: dark });
        }}
        active={appearance === "dark"}
      >
        {appearance === "dark" ? <Icons.Moon /> : <Icons.Sun />}
      </IconButton>
      <button
        className="tw-button"
        onClick={() => useStore.getState().setDialog("issues", true)}
        disabled={!project}
        title="Check the project for accessibility and structure issues"
      >
        <Icons.Cursor />
        Issues{issueBadge && issueBadge.errors + issueBadge.warnings > 0
          ? ` (${issueBadge.errors + issueBadge.warnings})`
          : ""}
      </button>
      <button className="tw-button" onClick={() => useStore.getState().setDialog("settings", true)} title="Project settings & design tokens">
        <Icons.Settings />
        Settings
      </button>
      <button className="tw-button tw-button-primary" onClick={() => useStore.getState().setDialog("export", true)} disabled={!project} title="Export website (Cmd+E)">
        <Icons.Export />
        Export
      </button>
    </div>
  );
}
