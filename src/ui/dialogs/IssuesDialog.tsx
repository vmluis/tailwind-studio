/** Check for Issues dialog — lists project health findings. */

import { useMemo, useState } from "react";
import { useStore } from "../../state/store";
import { Modal } from "./Modal";
import { checkProject, summarize, type Issue } from "../../core/issues";
import { Icons } from "../icons";

export function IssuesDialog() {
  const open_ = useStore((s) => s.dialogs.issues);
  const project = useStore((s) => s.project);
  const [level, setLevel] = useState<"all" | "error" | "warning" | "info">("all");

  const issues = useMemo(() => (project ? checkProject(project) : []), [project, open_]);
  const summary = summarize(issues);
  const filtered = issues.filter((i) => level === "all" || i.level === level);

  if (!open_ || !project) return null;

  const grouped = filtered.reduce<Record<string, Issue[]>>((acc, issue) => {
    (acc[issue.category] ??= []).push(issue);
    return acc;
  }, {});

  const navigate = (issue: Issue): void => {
    const s = useStore.getState();
    s.setActivePage(issue.pageId);
    if (issue.nodeId) s.select([issue.nodeId]);
    s.setDialog("issues", false);
  };

  return (
    <Modal
      title="Check for issues"
      onClose={() => useStore.getState().setDialog("issues", false)}
      wide
      footer={
        <>
          <div className="tw-dialog-status">
            <span className={summary.errors > 0 ? "tw-error" : "tw-ok"}>
              {summary.errors} errors
            </span>
            <span className="tw-warn">{summary.warnings} warnings</span>
            <span>{summary.infos} hints</span>
          </div>
          <button className="tw-button tw-button-ghost" onClick={() => useStore.getState().setDialog("issues", false)}>
            Close
          </button>
        </>
      }
    >
      <div className="tw-tabs">
        {(["all", "error", "warning", "info"] as const).map((l) => (
          <button key={l} className={`tw-tab${level === l ? " is-active" : ""}`} onClick={() => setLevel(l)}>
            {l === "all" ? `All (${issues.length})` : l === "error" ? `Errors (${summary.errors})` : l === "warning" ? `Warnings (${summary.warnings})` : `Hints (${summary.infos})`}
          </button>
        ))}
      </div>

      {Object.entries(grouped).length === 0 ? (
        <p className="tw-dialog-hint">No issues found. 🎉</p>
      ) : null}

      {Object.entries(grouped).map(([category, list]) => (
        <div className="tw-dialog-list" key={category}>
          <div className="tw-dialog-list-title">{category} ({list.length})</div>
          {list.map((issue) => (
            <button key={issue.id} className="tw-issue-row" onClick={() => navigate(issue)}>
              <span className={`tw-issue-level is-${issue.level}`} aria-label={issue.level}>
                {issue.level === "error" ? "✕" : issue.level === "warning" ? "!" : "i"}
              </span>
              <span className="tw-issue-body">
                <span className="tw-issue-message">{issue.message}</span>
                <span className="tw-issue-meta">
                  {issue.pageName} · &lt;{issue.tag}&gt;
                </span>
              </span>
              <Icons.Cursor />
            </button>
          ))}
        </div>
      ))}
    </Modal>
  );
}
