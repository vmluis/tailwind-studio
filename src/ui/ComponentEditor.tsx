/**
 * Editor dedicado de componentes — pantalla completa cargando SOLO la
 * definición que se está editando.
 *
 * Comparte lienzo, inspector y outline con el editor principal: el store
 * expone una «página activa» sintética sobre el borrador de la definición, así
 * que todas las herramientas funcionan sin cambios. Los cambios viven en un
 * borrador hasta que el usuario guarda (o descarta al cerrar).
 */

import { useEffect } from "react";
import { useStore } from "../state/store";
import { Canvas } from "./Canvas";
import { Inspector } from "./Inspector";
import { LeftPanel } from "./LeftPanel";
import { Icons } from "./icons";

export function ComponentEditor() {
  const draft = useStore((s) => s.componentDraft);
  const project = useStore((s) => s.project);
  const def = project?.components.find((c) => c.id === draft?.defId);

  // Atajos propios: el editor reemplaza al shell principal, así que replicamos
  // los que tienen sentido mientras se edita un componente.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const s = useStore.getState();
      const meta = e.metaKey || e.ctrlKey;
      const target = e.target as HTMLElement | null;
      const typing =
        !!target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);
      if (meta && e.key.toLowerCase() === "s") {
        e.preventDefault();
        s.saveComponentEdit();
        return;
      }
      if (meta && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) s.redo();
        else s.undo();
        return;
      }
      if (typing) return;
      if (e.key === "Escape") {
        s.selectParent();
      } else if (e.key === "Backspace" || e.key === "Delete") {
        if (s.selectedIds.length > 0) {
          e.preventDefault();
          s.deleteSelected();
        }
      } else if (meta && e.key.toLowerCase() === "d") {
        e.preventDefault();
        s.duplicateSelected();
      } else if (meta && e.key.toLowerCase() === "c") {
        s.copySelection();
      } else if (meta && e.key.toLowerCase() === "v") {
        s.paste();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (!draft || !def) return null;

  return (
    <div className="tw-comp-edit">
      <header className="tw-comp-edit-bar">
        <span className="tw-comp-edit-title">
          Editing component: <strong>{def.name}</strong>
        </span>
        <span className="tw-comp-edit-hint">
          Edits stay in a draft until you save. Style changes propagate to every instance when you update them
          (instance content is preserved).
        </span>
        <div className="tw-comp-edit-actions">
          <button
            className="tw-button"
            title="Propagate style to every instance of this component"
            onClick={() => useStore.getState().syncComponentInstances(def.id)}
          >
            <Icons.Redo />
            Update instances
          </button>
          <button
            className="tw-button"
            title="Export only this component to a .twcomp file"
            onClick={() => void useStore.getState().exportComponentFile([def.id])}
          >
            <Icons.Export />
            Export component
          </button>
          <button
            className="tw-button tw-button-ghost"
            title="Discard draft changes"
            onClick={() => useStore.getState().closeComponentEdit()}
          >
            Close without saving
          </button>
          <button
            className="tw-button tw-button-primary"
            title="Save the component definition and close"
            onClick={() => useStore.getState().saveComponentEdit()}
          >
            <Icons.Save />
            Save &amp; close
          </button>
        </div>
      </header>
      <div className="tw-comp-edit-body">
        <div className="tw-comp-edit-panel tw-comp-edit-left">
          <LeftPanel />
        </div>
        <main className="tw-comp-edit-canvas">
          <Canvas />
        </main>
        <div className="tw-comp-edit-panel tw-comp-edit-right">
          <Inspector />
        </div>
      </div>
    </div>
  );
}
