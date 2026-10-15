import { useEffect } from "react";
import { listen } from "@tauri-apps/api/event";
import { useStore } from "./state/store";
import { TitleBar } from "./ui/TitleBar";
import { Toolbar } from "./ui/Toolbar";
import { LeftPanel } from "./ui/LeftPanel";
import { Canvas } from "./ui/Canvas";
import { Inspector } from "./ui/Inspector";
import { StatusBar } from "./ui/StatusBar";
import { Welcome } from "./ui/Welcome";
import { NewProjectDialog } from "./ui/dialogs/NewProjectDialog";
import { ExportDialog } from "./ui/dialogs/ExportDialog";
import { SettingsDialog } from "./ui/dialogs/SettingsDialog";
import { ImportDialog } from "./ui/dialogs/ImportDialog";
import { RecoveryDialog } from "./ui/dialogs/RecoveryDialog";
import { IssuesDialog } from "./ui/dialogs/IssuesDialog";
import { CommandPalette } from "./ui/dialogs/CommandPalette";
import { PageTemplateDialog } from "./ui/dialogs/PageTemplateDialog";
import { ShortcutsDialog } from "./ui/dialogs/ShortcutsDialog";
import { FontsDialog } from "./ui/dialogs/FontsDialog";
import { FindReplaceDialog } from "./ui/dialogs/FindReplaceDialog";
import { ComponentExportDialog } from "./ui/dialogs/ComponentExportDialog";
import { OptimizeAssetDialog } from "./ui/dialogs/OptimizeAssetDialog";
import { ComponentEditor } from "./ui/ComponentEditor";
import { ConfirmDialog, PromptDialog } from "./ui/dialogs/ConfirmDialog";
import { CodePanel } from "./ui/Inspector";
import { PanelErrorBoundary } from "./ui/PanelErrorBoundary";
import { open } from "@tauri-apps/plugin-dialog";
import { WebviewWindow } from "@tauri-apps/api/webviewWindow";

export default function App() {
  const setUi = useStore((s) => s.setUi);
  const dirty = useStore((s) => s.dirty);

  // Restore UI preferences.
  useEffect(() => {
    try {
      const raw = localStorage.getItem("tailwindstudio:ui");
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, unknown>;
        setUi(parsed as never);
        // El lienzo debe arrancar en el mismo modo que la app: si no, la app
        // restaura oscuro pero el lienzo se ve claro (o al revés).
        const appearance = parsed["appearance"];
        if (appearance === "light" || appearance === "dark") {
          useStore.getState().setUi({ previewDark: appearance === "dark" });
        }
      }
    } catch {
      // ignore malformed prefs
    }
  }, [setUi]);

  // Persist UI preferences (debounced).
  useEffect(() => {
    const id = setTimeout(() => {
      const s = useStore.getState();
      localStorage.setItem(
        "tailwindstudio:ui",
        JSON.stringify({
          appearance: s.appearance,
          leftOpen: s.leftOpen,
          leftTab: s.leftTab,
          leftWidth: s.leftWidth,
          rightOpen: s.rightOpen,
          rightTab: s.rightTab,
          rightWidth: s.rightWidth,
          codeOpen: s.codeOpen,
          codeHeight: s.codeHeight,
          zoom: s.zoom,
        }),
      );
    }, 400);
    return () => clearTimeout(id);
  }, [
    setUi,
    useStore((s) => s.appearance),
    useStore((s) => s.leftOpen),
    useStore((s) => s.leftTab),
    useStore((s) => s.leftWidth),
    useStore((s) => s.rightOpen),
    useStore((s) => s.rightTab),
    useStore((s) => s.rightWidth),
    useStore((s) => s.codeOpen),
    useStore((s) => s.codeHeight),
    useStore((s) => s.zoom),
  ]);

  // Appearance on <html>.
  useEffect(() => {
    document.documentElement.classList.toggle("dark", useStore.getState().appearance === "dark");
  }, [useStore((s) => s.appearance)]);

  // Native menu events.
  useEffect(() => {
    // En el arnés de navegador (sin Tauri) la API de eventos rechaza: se
    // captura para no dejar una promesa sin manejar que ensucia la consola.
    let unlisten: (() => void) | null = null;
    listen<string>("menu-event", (event) => {
      const id = event.payload;
      const s = useStore.getState();
      switch (id) {
        case "new-project":
          s.setDialog("newProject", true);
          break;
        case "open-project":
          void (async () => {
            const dir = await open({ directory: true });
            if (typeof dir === "string") {
              const result = await s.openProjectDir(dir);
              if (!result.ok) s.setStatus(result.error ?? "Could not open project.", "error");
            }
          })();
          break;
        case "save-project":
          void (async () => {
            if (s.projectDir) await s.saveProject();
            else {
              const dir = await open({ directory: true });
              if (typeof dir === "string") await s.saveProjectAs(dir.endsWith(".tws") ? dir : `${dir}/${s.project?.name ?? "project"}.tws`);
            }
          })();
          break;
        case "save-project-as":
          void (async () => {
            const dir = await open({ directory: true });
            if (typeof dir === "string") await s.saveProjectAs(dir.endsWith(".tws") ? dir : `${dir}/${s.project?.name ?? "project"}.tws`);
          })();
          break;
        case "import-html":
          s.setDialog("import", true);
          break;
        case "export-site":
          if (s.project) s.setDialog("export", true);
          break;
        case "close-window":
          // Regla del proyecto: preservar el trabajo del usuario. Cerrar con
          // cambios sin guardar (y sin projectDir, donde el autosave ni
          // siquiera actúa) perdería todo: confirmamos antes de salir.
          if (s.dirty) {
            s.requestConfirm({
              title: "Unsaved changes",
              message:
                "You have unsaved changes.\n\nSave them before closing, or cancel to keep the app open.",
              confirmLabel: "Save and close",
              cancelLabel: "Keep editing",
              onConfirm: () => {
                void (async () => {
                  let dir = s.projectDir;
                  if (!dir) {
                    const picked = await open({ directory: true });
                    if (typeof picked === "string") {
                      dir = picked.endsWith(".tws")
                        ? picked
                        : `${picked}/${s.project?.name ?? "project"}.tws`;
                    }
                  }
                  // Sin ubicación elegida no cerramos: cerrar ahora sería
                  // descartar el trabajo sin guardar.
                  if (!dir) return;
                  const saved = await s.saveProjectAs(dir);
                  if (!saved) return; // el guardado falló: no cerramos
                  await WebviewWindow.getCurrent().close();
                })();
              },
            });
          } else {
            void WebviewWindow.getCurrent().close();
          }
          break;
        case "undo":
          s.undo();
          break;
        case "redo":
          s.redo();
          break;
        case "duplicate":
          s.duplicateSelected();
          break;
        case "delete":
          s.deleteSelected();
          break;
        case "select-parent":
          s.selectParent();
          break;
        case "select-all": {
          const page = s.activePage();
          if (page) s.select(page.root.children.map((c) => c.id));
          break;
        }
        case "reload-canvas":
          s.setStatus("Canvas reloads automatically with the document.", "info");
          break;
        case "toggle-left-panel":
          s.togglePanel("left");
          break;
        case "toggle-right-panel":
          s.togglePanel("right");
          break;
        case "toggle-code-panel":
          s.togglePanel("code");
          break;
        case "device-desktop":
          s.setViewport({ mode: "desktop", width: 1280, height: 800 });
          break;
        case "device-tablet":
          s.setViewport({ mode: "tablet", width: 834, height: 1112 });
          break;
        case "device-mobile":
          s.setViewport({ mode: "mobile", width: 390, height: 844 });
          break;
        case "zoom-in":
          s.setZoom(s.zoom + 0.1);
          break;
        case "zoom-out":
          s.setZoom(s.zoom - 0.1);
          break;
        case "zoom-reset":
          s.setZoom(1);
          break;
        case "check-issues":
          if (s.project) s.setDialog("issues", true);
          break;
        case "find-replace":
          if (s.project) s.setDialog("findReplace", true);
          break;
        case "toggle-box-model":
          useStore.setState({ canvasBoxModel: !s.canvasBoxModel });
          break;
        case "show-shortcuts":
          s.setDialog("shortcuts", true);
          break;
        case "toggle-preview":
          s.setPreviewMode(!s.previewMode);
          break;
        case "command-palette":
          s.setDialog("commandPalette", true);
          break;
        case "toggle-dark-mode":
          // Mismo criterio que el botón del toolbar: app + preview del lienzo.
          s.setUi({
            appearance: s.appearance === "dark" ? "light" : "dark",
            previewDark: s.appearance !== "dark",
          });
          break;
        case "open-docs":
          void (async () => {
            const { openUrl } = await import("@tauri-apps/plugin-opener");
            await openUrl("https://tailwindcss.com/docs");
          })().catch(() => {});
          break;
        default:
          break;
      }
    })
      .then((fn) => {
        unlisten = fn;
      })
      .catch(() => {
        // Sin Tauri (arnés de e2e en navegador): no hay menús nativos.
      });
    return () => {
      unlisten?.();
    };
  }, []);

  // Global keyboard shortcuts.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const s = useStore.getState();
      const target = e.target as HTMLElement | null;
      const typing =
        target &&
        (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);
      const meta = e.metaKey || e.ctrlKey;

      if (meta && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void (async () => {
          if (s.projectDir) await s.saveProject();
          else {
            const dir = await open({ directory: true });
            if (typeof dir === "string") await s.saveProjectAs(dir.endsWith(".tws") ? dir : `${dir}/${s.project?.name ?? "project"}.tws`);
          }
        })();
        return;
      }
      if (meta && e.key.toLowerCase() === "e" && s.project) {
        e.preventDefault();
        s.setDialog("export", true);
        return;
      }
      if (meta && e.key.toLowerCase() === "n") {
        e.preventDefault();
        s.setDialog("newProject", true);
        return;
      }
      if (meta && e.key.toLowerCase() === "o") {
        e.preventDefault();
        void (async () => {
          const dir = await open({ directory: true });
          if (typeof dir === "string") {
            const result = await s.openProjectDir(dir);
            if (!result.ok) s.setStatus(result.error ?? "Could not open project.", "error");
          }
        })();
        return;
      }
      if (meta && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) s.redo();
        else s.undo();
        return;
      }
      if (meta && e.key.toLowerCase() === "d") {
        e.preventDefault();
        s.duplicateSelected();
        return;
      }
      if (meta && e.key.toLowerCase() === "k") {
        e.preventDefault();
        s.setDialog("commandPalette", true);
        return;
      }
      if (meta && e.key.toLowerCase() === "f") {
        e.preventDefault();
        s.setDialog("findReplace", true);
        return;
      }
      if (e.key === "/" && !meta && !typing) {
        e.preventDefault();
        s.setDialog("shortcuts", true);
        return;
      }
      if (e.key === "F" && e.shiftKey && !meta) {
        e.preventDefault();
        s.setDialog("issues", true);
        return;
      }
      if (meta && e.shiftKey && e.key.toLowerCase() === "p") {
        e.preventDefault();
        s.setPreviewMode(!s.previewMode);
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
      } else if (meta && e.key.toLowerCase() === "c") {
        s.copySelection();
      } else if (meta && e.key.toLowerCase() === "v") {
        s.paste();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Autosave recovery snapshots every 20s while dirty.
  useEffect(() => {
    const id = setInterval(() => {
      if (useStore.getState().dirty) void useStore.getState().autosave();
    }, 20_000);
    return () => clearInterval(id);
  }, []);

  // Live reload: rebuild the browser preview shortly after edits.
  const previewActive = useStore((s) => s.previewActive);
  const activePageId = useStore((s) => s.activePageId);
  const appearance = useStore((s) => s.appearance);
  useEffect(() => {
    if (!previewActive) return;
    const id = setTimeout(() => {
      void useStore.getState().rebuildPreview();
    }, 500);
    return () => clearTimeout(id);
    // La apariencia también dispara el rebuild: el preview debe pasar de
    // oscuro a claro (y al revés) sin necesidad de editar nada más.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previewActive, useStore((s) => s.project), useStore((s) => s.activePageId), appearance]);

  // El preview sigue a la página seleccionada: al cambiar de página con el
  // servidor en marcha, se abre esa página en el navegador (sin reiniciar
  // nada). El debounce evita abrir pestañas en cada cambio rápido.
  useEffect(() => {
    if (!previewActive || !activePageId) return;
    const id = setTimeout(() => {
      void useStore.getState().focusPreviewPage();
    }, 800);
    return () => clearTimeout(id);
  }, [previewActive, activePageId]);

  // Warn before closing with unsaved changes (webview beforeunload is not
  // available in Tauri; the macOS close menu still works, autosave covers it).
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent): string | undefined => {
      if (dirty) {
        e.preventDefault();
        return "You have unsaved changes.";
      }
      return undefined;
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  const leftOpen = useStore((s) => s.leftOpen);
  const rightOpen = useStore((s) => s.rightOpen);
  const codeOpen = useStore((s) => s.codeOpen);
  const leftWidth = useStore((s) => s.leftWidth);
  const rightWidth = useStore((s) => s.rightWidth);
  const codeHeight = useStore((s) => s.codeHeight);
  const componentDraft = useStore((s) => s.componentDraft);

  // Editor dedicado de componente: reemplaza al shell principal hasta que se
  // guarde o se cierre (ver ComponentEditor).
  if (componentDraft) return <ComponentEditor />;

  return (
    <div className="tw-app">
      <TitleBar />
      <Toolbar />
      <div className="tw-workspace">
        {leftOpen ? (
          <>
            <div className="tw-panel-host tw-panel-host-left" style={{ width: leftWidth }}>
              <PanelErrorBoundary name="Left panel">
                <LeftPanel />
              </PanelErrorBoundary>
            </div>
            <PanelDivider which="left" />
          </>
        ) : null}

        <main className="tw-center">
          <PanelErrorBoundary name="Canvas">
            <Canvas />
          </PanelErrorBoundary>
          {codeOpen ? (
            <>
              <PanelDivider which="code" />
              <div className="tw-code-host" style={{ height: codeHeight }}>
                <PanelErrorBoundary name="Code editor">
                  <InspectorCodeSlot />
                </PanelErrorBoundary>
              </div>
            </>
          ) : null}
        </main>

        {rightOpen ? (
          <>
            <PanelDivider which="right" />
            <div className="tw-panel-host tw-panel-host-right" style={{ width: rightWidth }}>
              <PanelErrorBoundary name="Inspector">
                <Inspector />
              </PanelErrorBoundary>
            </div>
          </>
        ) : null}
      </div>
      <StatusBar />
      <Welcome />
      <NewProjectDialog />
      <ExportDialog />
      <SettingsDialog />
      <ImportDialog />
      <RecoveryDialog />
      <IssuesDialog />
      <CommandPalette />
      <PageTemplateDialog />
      <ShortcutsDialog />
      <FontsDialog />
      <FindReplaceDialog />
      <ComponentExportDialog />
      <OptimizeAssetDialog />
      <ConfirmDialog />
      <PromptDialog />
    </div>
  );
}

/** The code editor slot inside the bottom panel (HTML/CSS/JS of the page). */
function InspectorCodeSlot() {
  return (
    <div className="tw-code-slot">
      <CodePanel />
    </div>
  );
}

function PanelDivider({ which }: { which: "left" | "right" | "code" }) {
  const s = useStore.getState();
  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>): void => {
    e.preventDefault();
    const startX = e.clientX;
    const startY = e.clientY;
    const startLeft = s.leftWidth;
    const startRight = s.rightWidth;
    const startCode = s.codeHeight;
    const onMove = (ev: PointerEvent): void => {
      const st = useStore.getState();
      if (which === "left") st.setUi({ leftWidth: Math.min(560, Math.max(200, startLeft + ev.clientX - startX)) });
      if (which === "right") st.setUi({ rightWidth: Math.min(560, Math.max(240, startRight - (ev.clientX - startX))) });
      if (which === "code") st.setUi({ codeHeight: Math.min(640, Math.max(120, startCode - (ev.clientY - startY))) });
    };
    const onUp = (): void => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  return (
    <div
      className={`tw-panel-divider tw-panel-divider-${which}`}
      onPointerDown={onPointerDown}
      role="separator"
      aria-orientation={which === "code" ? "horizontal" : "vertical"}
      aria-label={which === "code" ? "Resize code panel" : "Resize panel"}
    />
  );
}
