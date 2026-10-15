/** Export dialog — destination, options, progress and result. */

import { useState } from "react";
import { useStore } from "../../state/store";
import { Modal } from "./Modal";
import { open } from "@tauri-apps/plugin-dialog";
import { Field, Toggle } from "../controls";
import { Icons } from "../icons";
import { invoke } from "@tauri-apps/api/core";
import type { ExportReport } from "../../core/export";

export function ExportDialog() {
  const open_ = useStore((s) => s.dialogs.export);
  const setDialog = useStore.getState().setDialog;
  const project = useStore((s) => s.project);
  const lastExport = useStore((s) => s.lastExport);

  const [destDir, setDestDir] = useState("");
  const [minifyCss, setMinifyCss] = useState(false);
  const [minifyHtml, setMinifyHtml] = useState(false);
  const [skipUnusedAssets, setSkipUnusedAssets] = useState(true);
  const [exportLabels, setExportLabels] = useState(false);
  const [absolutePaths, setAbsolutePaths] = useState(false);
  // Por defecto, la exportación sigue el modo en que se diseñó (oscuro si la
  // app está en oscuro); el usuario puede anularlo en el diálogo.
  const [darkMode, setDarkMode] = useState(
    () => useStore.getState().appearance === "dark",
  );
  const [websiteUrl, setWebsiteUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<ExportReport | null>(null);
  const [format, setFormat] = useState<"html" | "jsx" | "tsx">("html");

  if (!open_ || !project) return null;

  const chooseDir = async (): Promise<void> => {
    const dir = await open({ directory: true, title: "Export website to…" });
    if (typeof dir === "string") setDestDir(dir);
  };

  const doExport = async (): Promise<void> => {
    if (!destDir.trim()) {
      setError("Choose a destination folder.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (format === "html") {
        const result = await useStore.getState().exportSite(destDir.trim(), {
          minifyCss,
          minifyHtml,
          skipUnusedAssets,
          exportLabels,
          absolutePaths,
          websiteUrl,
          dark: darkMode,
        });
        setReport(result);
      } else {
        const result = await useStore.getState().exportReactSite(destDir.trim(), format, { skipUnusedAssets });
        setReport({
          files: result.files,
          warnings: result.warnings,
          totalBytes: result.totalBytes,
          cssClasses: 0,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title="Export website"
      onClose={() => setDialog("export", false)}
      footer={
        <>
          <div className="tw-dialog-status">
            {error ? <span className="tw-error">{error}</span> : null}
            {report ? (
              <span className="tw-ok">
                {report.files.length} files · {(report.totalBytes / 1024).toFixed(1)} KB · {report.cssClasses} CSS classes
              </span>
            ) : null}
          </div>
          <button className="tw-button tw-button-ghost" onClick={() => setDialog("export", false)}>
            Close
          </button>
          {report ? (
            <button
              className="tw-button"
              onClick={() => invoke("reveal_in_finder", { path: destDir.trim() }).catch(() => {})}
            >
              <Icons.Folder />
              Reveal in Finder
            </button>
          ) : null}
          <button className="tw-button tw-button-primary" onClick={doExport} disabled={busy}>
            {busy ? "Building…" : "Export"}
          </button>
        </>
      }
    >
      <p className="tw-dialog-hint">
        Exports a static website: semantic HTML pages, Tailwind CSS compiled from your actual content, page
        JavaScript and local assets. The project itself is never modified.
      </p>

      <Field label="Destination folder">
        <div className="tw-row">
          <input className="tw-input" value={destDir} readOnly placeholder="Choose a folder…" />
          <button className="tw-button" onClick={chooseDir}>
            Choose…
          </button>
        </div>
      </Field>

      <Field label="Format">
        <div className="tw-segmented" role="group">
          {(["html", "jsx", "tsx"] as const).map((f) => (
            <button
              key={f}
              type="button"
              className={`tw-segmented-item${format === f ? " is-active" : ""}`}
              onClick={() => setFormat(f)}
            >
              {f === "html" ? "HTML" : f === "jsx" ? "React JSX" : "React TSX"}
            </button>
          ))}
        </div>
      </Field>

      {format === "html" ? (
        <>
          <Field label="Options">
            <div className="tw-stack">
            <Toggle checked={minifyCss} onChange={setMinifyCss} label="Minify CSS" />
          <Toggle checked={minifyHtml} onChange={setMinifyHtml} label="Minify HTML" />
          <Toggle
            checked={skipUnusedAssets}
            onChange={setSkipUnusedAssets}
            label="Copy only referenced assets"
          />
          <Toggle
            checked={exportLabels}
            onChange={setExportLabels}
            label="Export labels as HTML comments"
          />
          <Toggle
            checked={absolutePaths}
            onChange={setAbsolutePaths}
            label="Use root-absolute asset paths (/assets/…)"
          />
          <Toggle
            checked={darkMode}
            onChange={setDarkMode}
            label={'Export in dark mode (class="dark" on <html>)'}
          />
        </div>
      </Field>

          <Field label="Website URL" hint="Used for sitemap.xml and robots.txt generation.">
            <input
              className="tw-input"
              value={websiteUrl}
              placeholder="https://example.com"
              onChange={(e) => setWebsiteUrl(e.target.value)}
            />
          </Field>
        </>
      ) : (
        <p className="tw-dialog-hint">
          Exports one React component per page (<code>{format === "tsx" ? ".tsx" : ".jsx"}</code>), an{" "}
          <code>index</code> barrel and the compiled Tailwind CSS as <code>src/styles.css</code>. Reusable
          components are resolved into their templates.
        </p>
      )}

      <div className="tw-dialog-list">
        <div className="tw-dialog-list-title">Pages</div>
        {project.pages.map((p) => (
          <div key={p.id} className="tw-dialog-row">
            <span>{p.fileName}</span>
            <span className="tw-dialog-row-meta">
              {p.hidden ? "hidden" : p.id === project.homepageId ? "index" : p.name}
            </span>
          </div>
        ))}
      </div>

      {report && report.warnings.length > 0 ? (
        <div className="tw-dialog-list">
          <div className="tw-dialog-list-title">Warnings ({report.warnings.length})</div>
          {report.warnings.map((w, i) => (
            <div key={i} className="tw-dialog-row">
              <span className="tw-warn">{w}</span>
            </div>
          ))}
        </div>
      ) : null}

      {report ? (
        <div className="tw-dialog-list">
          <div className="tw-dialog-list-title">Written files</div>
          {report.files.slice(0, 30).map((f, i) => (
            <div key={i} className="tw-dialog-row">
              <span>{f}</span>
            </div>
          ))}
        </div>
      ) : null}

      {lastExport && !report ? null : null}
    </Modal>
  );
}
