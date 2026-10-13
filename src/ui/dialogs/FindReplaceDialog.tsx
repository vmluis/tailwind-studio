/** Find & replace dialog. */

import { useState } from "react";
import { useStore } from "../../state/store";
import { Modal } from "./Modal";
import { Toggle } from "../controls";

export function FindReplaceDialog() {
  const open_ = useStore((s) => s.dialogs.findReplace);
  const page = useStore((s) => s.activePage());
  const [query, setQuery] = useState("");
  const [replace, setReplace] = useState("");
  const [scope, setScope] = useState<"page" | "project">("project");
  const [matchCase, setMatchCase] = useState(false);
  const [wholeToken, setWholeToken] = useState(false);
  const [result, setResult] = useState<number | null>(null);

  if (!open_ || !page) return null;

  const run = (): void => {
    if (!query.trim()) return;
    if (scope === "page" && !window.confirm(`Replace in “${page.name}” only? This is undoable with ⌘Z.`)) return;
    if (scope === "project" && !window.confirm("Replace across ALL pages? This is undoable with ⌘Z.")) return;
    const res = useStore.getState().runFindReplace({
      query,
      replace,
      scope,
      pageId: scope === "page" ? page.id : null,
      matchCase,
      wholeToken,
    });
    setResult(res.replaced);
  };

  return (
    <Modal
      title="Find & replace"
      onClose={() => useStore.getState().setDialog("findReplace", false)}
      footer={
        <>
          <div className="tw-dialog-status">
            {result !== null ? (
              <span className={result > 0 ? "tw-ok" : "tw-warn"}>
                {result > 0 ? `${result} replacement(s)` : "No matches"}
              </span>
            ) : null}
          </div>
          <button className="tw-button tw-button-ghost" onClick={() => useStore.getState().setDialog("findReplace", false)}>
            Close
          </button>
          <button className="tw-button tw-button-primary" onClick={run} disabled={!query.trim()}>
            Replace
          </button>
        </>
      }
    >
      <div className="tw-stack">
        <label className="tw-field">
          <span className="tw-field-label">Find</span>
          <input className="tw-input" value={query} autoFocus onChange={(e) => { setQuery(e.target.value); setResult(null); }} />
        </label>
        <label className="tw-field">
          <span className="tw-field-label">Replace with</span>
          <input className="tw-input" value={replace} onChange={(e) => setReplace(e.target.value)} />
        </label>
        <div className="tw-segmented" role="group">
          <button
            type="button"
            className={`tw-segmented-item${scope === "page" ? " is-active" : ""}`}
            onClick={() => setScope("page")}
          >
            This page
          </button>
          <button
            type="button"
            className={`tw-segmented-item${scope === "project" ? " is-active" : ""}`}
            onClick={() => setScope("project")}
          >
            All pages
          </button>
        </div>
        <Toggle checked={matchCase} onChange={setMatchCase} label="Match case" />
        <Toggle checked={wholeToken} onChange={setWholeToken} label="Match whole class tokens / attribute values only" />
      </div>
    </Modal>
  );
}
