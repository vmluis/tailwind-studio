/** Import dialog — paste HTML or import a folder of HTML files. */

import { useState } from "react";
import { useStore } from "../../state/store";
import { Modal } from "./Modal";
import { open } from "@tauri-apps/plugin-dialog";
import { Field, Toggle } from "../controls";
import { Icons } from "../icons";

export function ImportDialog() {
  const open_ = useStore((s) => s.dialogs.import);
  const [mode, setMode] = useState<"folder" | "paste">("folder");
  const [pasted, setPasted] = useState("");
  const [intoProject, setIntoProject] = useState(false);
  const [busy, setBusy] = useState(false);
  const [summary, setSummary] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!open_) return null;

  const runFolderImport = async (): Promise<void> => {
    const dir = await open({ directory: true, title: "Select a folder with HTML files" });
    if (typeof dir !== "string") return;
    setBusy(true);
    setError(null);
    try {
      const result = await useStore.getState().importSiteDir(dir);
      setSummary(
        `Imported ${result.pages.length} page${result.pages.length === 1 ? "" : "s"} and ${result.copiedAssets.length} asset${result.copiedAssets.length === 1 ? "" : "s"}.` +
          (result.unresolvedRefs.length > 0 ? ` ${result.unresolvedRefs.length} references could not be resolved.` : ""),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const runPasteImport = (): void => {
    setBusy(true);
    setError(null);
    try {
      // Split pasted content by <!doctype / <html boundaries into pages.
      const chunks = pasted
        .split(/(?=<!doctype[\s\S]*?<html[\s\S]*?<\/html>|<!doctype[\s\S]*?<\/html>|<html[\s\S]*?<\/html>)/i)
        .map((c) => c.trim())
        .filter((c) => c.toLowerCase().includes("<html") || c.toLowerCase().includes("<body") || c.length > 40);
      const files = (chunks.length > 0 ? chunks : [pasted]).map((content, i) => ({
        name: `pasted-${i + 1}.html`,
        content,
      }));
      const result = useStore.getState().importHtml(files);
      setSummary(
        `Imported ${result.pages.length} page${result.pages.length === 1 ? "" : "s"}.` +
          (result.unresolvedRefs.length > 0
            ? ` ${result.unresolvedRefs.length} local references were left untouched — import from a folder to copy assets.`
            : ""),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title="Import an existing site"
      onClose={() => useStore.getState().setDialog("import", false)}
      footer={
        <>
          <div className="tw-dialog-status">
            {error ? <span className="tw-error">{error}</span> : null}
            {summary ? <span className="tw-ok">{summary}</span> : null}
          </div>
          <button className="tw-button tw-button-ghost" onClick={() => useStore.getState().setDialog("import", false)}>
            Close
          </button>
          {mode === "folder" ? (
            <button className="tw-button tw-button-primary" onClick={runFolderImport} disabled={busy}>
              {busy ? "Importing…" : "Choose folder & import"}
            </button>
          ) : (
            <button className="tw-button tw-button-primary" onClick={runPasteImport} disabled={busy || pasted.trim().length === 0}>
              Import pasted HTML
            </button>
          )}
        </>
      }
    >
      <div className="tw-tabs">
        <button className={`tw-tab${mode === "folder" ? " is-active" : ""}`} onClick={() => setMode("folder")}>
          From a folder
        </button>
        <button className={`tw-tab${mode === "paste" ? " is-active" : ""}`} onClick={() => setMode("paste")}>
          Paste HTML
        </button>
      </div>

      {mode === "folder" ? (
        <>
          <p className="tw-dialog-hint">
            Select a folder containing a static HTML site. HTML files become pages; referenced local images,
            stylesheets, scripts and fonts are copied into the project and the references are rewritten.
          </p>
          <Field label="Imported pages are added to the current project">
            <Toggle
              checked={intoProject}
              onChange={(v) => setIntoProject(v)}
              label={intoProject ? "Adding to current project" : "Create a project first if none is open"}
            />
          </Field>
        </>
      ) : (
        <>
          <p className="tw-dialog-hint">
            Paste one or more complete HTML documents. External assets stay untouched; local references are
            reported after import.
          </p>
          <textarea
            className="tw-input tw-textarea tw-mono"
            rows={14}
            value={pasted}
            placeholder="<!doctype html><html>…</html>"
            onChange={(e) => setPasted(e.target.value)}
          />
        </>
      )}

      <p className="tw-dialog-hint">
        <Icons.Import /> Import preserves unsupported markup instead of discarding it. React apps and complex
        JavaScript-driven sites import as editable HTML + code-only regions.
      </p>
    </Modal>
  );
}
