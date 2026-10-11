/** Recovery prompt — offers to restore autosave snapshots. */

import { useStore } from "../../state/store";
import { Modal } from "./Modal";

export function RecoveryDialog() {
  const names = useStore((s) => s.dialogs.recovery);
  if (!names || names.length === 0) return null;

  return (
    <Modal
      title="Recover unsaved work"
      onClose={() => useStore.getState().discardRecovery()}
      footer={
        <>
          <button className="tw-button tw-button-ghost" onClick={() => useStore.getState().discardRecovery()}>
            Discard
          </button>
          <button
            className="tw-button tw-button-primary"
            onClick={() => useStore.getState().restoreRecovery(names[names.length - 1]!)}
          >
            Restore latest snapshot
          </button>
        </>
      }
    >
      <p className="tw-dialog-hint">
        Tailwind Studio found {names.length} autosave snapshot{names.length === 1 ? "" : "s"} for this project.
        The snapshot contains work from an unsaved session. Restore it to continue, or discard it.
      </p>
      <div className="tw-dialog-list">
        {names.map((n) => (
          <div key={n} className="tw-dialog-row">
            <span>{n}</span>
            <button className="tw-button tw-button-ghost" onClick={() => useStore.getState().restoreRecovery(n)}>
              Restore
            </button>
          </div>
        ))}
      </div>
    </Modal>
  );
}
