/** Keyboard shortcuts cheat-sheet. */

import { useStore } from "../../state/store";
import { Modal } from "./Modal";

const GROUPS: { title: string; items: [string, string][] }[] = [
  {
    title: "Project",
    items: [
      ["⌘N", "New project"],
      ["⌘O", "Open project"],
      ["⌘S", "Save project"],
      ["⇧⌘S", "Save As"],
      ["⌘E", "Export website"],
      ["⌘F", "Find & Replace…"],
      ["⌘K", "Command palette"],
    ],
  },
  {
    title: "Editing",
    items: [
      ["⌘Z / ⇧⌘Z", "Undo / Redo"],
      ["⌘C / ⌘V", "Copy / Paste"],
      ["⌘D", "Duplicate selection"],
      ["⌫", "Delete selection"],
      ["Esc", "Select parent"],
      ["Double click", "Edit text inline"],
      ["Drag selection edge", "Change padding / margin"],
    ],
  },
  {
    title: "View",
    items: [
      ["⇧⌘P", "Toggle preview mode"],
      ["F", "Check for issues"],
      ["⌘+ / ⌘-", "Zoom in / out"],
    ],
  },
];

export function ShortcutsDialog() {
  const open_ = useStore((s) => s.dialogs.shortcuts);
  if (!open_) return null;
  return (
    <Modal title="Keyboard shortcuts" onClose={() => useStore.getState().setDialog("shortcuts", false)}>
      {GROUPS.map((group) => (
        <div className="tw-dialog-list" key={group.title}>
          <div className="tw-dialog-list-title">{group.title}</div>
          {group.items.map(([keys, label]) => (
            <div className="tw-dialog-row" key={keys}>
              <span>{label}</span>
              <kbd className="tw-kbd">{keys}</kbd>
            </div>
          ))}
        </div>
      ))}
    </Modal>
  );
}
