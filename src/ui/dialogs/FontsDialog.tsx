/** Google Fonts browser — searchable catalog with live previews. */

import { useMemo, useState } from "react";
import { useStore } from "../../state/store";
import { Modal } from "./Modal";
import { FONT_CATEGORIES, fontTokenName, searchFonts } from "../../core/googleFonts";
import { Icons } from "../icons";

export function FontsDialog() {
  const open_ = useStore((s) => s.dialogs.fonts);
  // NOTE: the fallback must live OUTSIDE the selector — a fresh array inside
  // the selector would break useSyncExternalStore's snapshot caching.
  const added = (useStore((s) => s.project?.settings.googleFonts)) ?? [];
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string>("");

  const fonts = useMemo(() => searchFonts(query, category || undefined), [query, category]);

  if (!open_) return null;

  const add = (family: string, asToken: boolean): void => {
    const s = useStore.getState();
    s.addGoogleFont(family);
    if (asToken) s.addThemeFont(fontTokenName(family), `"${family}", ${categoryOf(family)}`);
    s.setDialog("fonts", false);
    s.setStatus(`Added ${family}${asToken ? " as a font token" : ""}.`, "success");
  };

  return (
    <Modal title="Google Fonts" onClose={() => useStore.getState().setDialog("fonts", false)} wide>
      <div className="tw-row">
        <input
          className="tw-input"
          placeholder="Search families…"
          value={query}
          autoFocus
          onChange={(e) => setQuery(e.target.value)}
        />
        <select className="tw-select" value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">All categories</option>
          {FONT_CATEGORIES.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </select>
      </div>

      <div className="tw-fonts-grid">
        {fonts.map((f) => {
          const isAdded = added.includes(f.family);
          return (
            <div className="tw-font-card" key={f.family}>
              <div className="tw-font-preview" style={{ fontFamily: `"${f.family}", ${f.category}` }}>
                Ag designing pages 123
              </div>
              <div className="tw-font-meta">
                <span className="tw-font-name">{f.family}</span>
                <span className="tw-font-cat">{f.category}</span>
              </div>
              <div className="tw-font-actions">
                <button
                  className="tw-button"
                  disabled={isAdded}
                  onClick={() => add(f.family, false)}
                  title={isAdded ? "Already added" : "Load this font in the project"}
                >
                  {isAdded ? "Added" : <Icons.Plus />}
                  {isAdded ? "Added" : "Add"}
                </button>
                {!isAdded ? (
                  <button
                    className="tw-button tw-button-ghost"
                    onClick={() => add(f.family, true)}
                    title="Add the font and a matching font-* token"
                  >
                    + token
                  </button>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>
      {fonts.length === 0 ? <p className="tw-dialog-hint">No fonts match your search.</p> : null}
      <p className="tw-dialog-hint">
        Fonts are loaded from Google Fonts when the project renders. Adding a token also creates
        <code> font-&lt;name&gt;</code> utilities from it.
      </p>
    </Modal>
  );
}

function categoryOf(family: string): string {
  const f = searchFonts(family)[0];
  return f?.category ?? "sans-serif";
}
