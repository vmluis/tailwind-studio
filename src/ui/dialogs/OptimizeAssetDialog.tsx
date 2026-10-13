/** Asset optimization dialog — re-encode an image. */

import { useState } from "react";
import { useStore } from "../../state/store";
import { Modal } from "./Modal";
import { Field, Toggle } from "../controls";
import { invoke } from "@tauri-apps/api/core";
import { invalidateAsset } from "../../state/assets";

export function OptimizeAssetDialog() {
  const open_ = useStore((s) => s.dialogs.optimizeAsset);
  const project = useStore((s) => s.project);
  const projectDir = useStore((s) => s.projectDir);
  const assetName = useStore((s) => s.optimizeTarget);
  const [quality, setQuality] = useState(80);
  const [webp, setWebp] = useState(false);
  const [result, setResult] = useState<{ oldSize: number; newSize: number; renamed: string | null } | null>(null);
  const [busy, setBusy] = useState(false);

  if (!open_ || !project || !projectDir || !assetName) return null;

  const run = async (): Promise<void> => {
    setBusy(true);
    try {
      const res = await invoke<{
        new_file_name: string | null;
        old_size: number;
        new_size: number;
        saved: number;
      }>("optimize_asset", {
        projectDir,
        fileName: assetName,
        quality,
        convertWebp: webp,
      });
      setResult({ oldSize: res.old_size, newSize: res.new_size, renamed: res.new_file_name });
      if (res.new_file_name) {
        // Rewrite references to the new file name across the project.
        const replaced = useStore.getState().runFindReplace({
          query: assetName,
          replace: res.new_file_name,
          scope: "project",
          matchCase: true,
          wholeToken: false,
        });
        invalidateAsset(projectDir, assetName);
        invalidateAsset(projectDir, res.new_file_name);
        useStore.getState().setAssetName(assetName, res.new_file_name);
        void replaced;
      }
    } catch (err) {
      useStore.getState().setStatus(`Optimization failed: ${String(err)}`, "error");
    } finally {
      setBusy(false);
    }
  };

  const kb = (n: number): string => `${(n / 1024).toFixed(1)} KB`;

  return (
    <Modal
      title={`Optimize ${assetName}`}
      onClose={() => useStore.getState().setDialog("optimizeAsset", false)}
      footer={
        <>
          <div className="tw-dialog-status">
            {result ? (
              <span className={result.newSize < result.oldSize ? "tw-ok" : "tw-warn"}>
                {result.newSize < result.oldSize
                  ? `Saved ${kb(result.oldSize - result.newSize)} (${kb(result.oldSize)} → ${kb(result.newSize)})`
                  : "Already optimal — file unchanged"}
                {result.renamed ? ` · now ${result.renamed}` : ""}
              </span>
            ) : null}
          </div>
          <button className="tw-button tw-button-ghost" onClick={() => useStore.getState().setDialog("optimizeAsset", false)}>
            Close
          </button>
          <button className="tw-button tw-button-primary" onClick={() => void run()} disabled={busy}>
            {busy ? "Optimizing…" : "Optimize"}
          </button>
        </>
      }
    >
      <p className="tw-dialog-hint">
        Images are re-encoded locally. The app never writes a file larger than the original.
      </p>
      <Field label={`JPEG quality: ${quality}`}>
        <input
          className="tw-slider"
          type="range"
          min={40}
          max={95}
          value={quality}
          onChange={(e) => setQuality(Number(e.target.value))}
        />
      </Field>
      <Toggle checked={webp} onChange={setWebp} label="Convert to WebP (updates all references)" />
    </Modal>
  );
}
