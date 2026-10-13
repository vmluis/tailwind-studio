/** Page template chooser — creates a page from a full-page template. */

import { useStore } from "../../state/store";
import { PAGE_TEMPLATES } from "../../core/pageTemplates";
import { Modal } from "./Modal";

export function PageTemplateDialog() {
  const open_ = useStore((s) => s.dialogs.pageTemplate);
  if (!open_) return null;

  return (
    <Modal title="New page from template" onClose={() => useStore.getState().setDialog("pageTemplate", false)} wide>
      <div className="tw-template-grid">
        {PAGE_TEMPLATES.map((t) => (
          <button
            key={t.id}
            className="tw-template-card"
            onClick={() => {
              useStore.getState().addPageFromTemplate(t.id);
              useStore.getState().setDialog("pageTemplate", false);
            }}
          >
            <span className="tw-template-name">{t.name}</span>
            <span className="tw-template-desc">{t.description}</span>
          </button>
        ))}
      </div>
      <div className="tw-component-actions">
        <button
          className="tw-button tw-button-ghost"
          onClick={() => {
            useStore.getState().addPage();
            useStore.getState().setDialog("pageTemplate", false);
          }}
        >
          Start from a blank page instead
        </button>
      </div>
    </Modal>
  );
}
