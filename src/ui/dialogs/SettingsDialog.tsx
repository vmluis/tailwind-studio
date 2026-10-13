/** Settings dialog — design tokens, fonts, safelist, project & pages. */

import { useState } from "react";
import { useStore } from "../../state/store";
import { Modal } from "./Modal";
import { IconButton, TextInput } from "../controls";
import { Icons } from "../icons";

type Tab = "tokens" | "fonts" | "css" | "pages" | "about";

export function SettingsDialog() {
  const open_ = useStore((s) => s.dialogs.settings);
  const project = useStore((s) => s.project);
  const [tab, setTab] = useState<Tab>("tokens");

  if (!open_ || !project) return null;
  const s = project.settings;

  return (
    <Modal title="Project settings" onClose={() => useStore.getState().setDialog("settings", false)} wide>
      <div className="tw-tabs">
        {(["tokens", "fonts", "css", "pages", "about"] as Tab[]).map((t) => (
          <button key={t} className={`tw-tab${tab === t ? " is-active" : ""}`} onClick={() => setTab(t)}>
            {t === "tokens" ? "Colors & theme" : t === "fonts" ? "Fonts" : t === "css" ? "CSS" : t === "pages" ? "Pages" : "About"}
          </button>
        ))}
      </div>

      {tab === "tokens" ? (
        <ThemeColorsEditor />
      ) : null}
      {tab === "fonts" ? (
        <>
          <h3 className="tw-dialog-subtitle">Theme fonts</h3>
          <p className="tw-dialog-hint">
            Tokens become <code>font-{"{name}"}</code> utilities on every element.
          </p>
          {s.themeFonts.map((f) => (
            <div className="tw-row" key={f.name}>
              <code className="tw-badge">font-{f.name}</code>
              <TextInput value={f.value} onChange={(v) => useStore.getState().addThemeFont(f.name, v)} />
              <IconButton title="Remove" onClick={() => useStore.getState().removeThemeFont(f.name)}>
                <Icons.Trash />
              </IconButton>
            </div>
          ))}
          <ThemeFontAdd />
          <h3 className="tw-dialog-subtitle">Google Fonts</h3>
          <p className="tw-dialog-hint">Loaded by exported pages and the canvas.</p>
          {s.googleFonts.map((f) => (
            <div className="tw-row" key={f}>
              <span>{f}</span>
              <IconButton title="Remove" onClick={() => useStore.getState().removeGoogleFont(f)}>
                <Icons.Trash />
              </IconButton>
            </div>
          ))}
          <button className="tw-button" onClick={() => useStore.getState().setDialog("fonts", true)}>
            <Icons.Plus />
            Browse Google Fonts…
          </button>
          <GoogleFontAdd />
        </>
      ) : null}

      {tab === "css" ? (
        <>
          <h3 className="tw-dialog-subtitle">Tailwind entry CSS</h3>
          <p className="tw-dialog-hint">
            The first stylesheet every page loads. Uses Tailwind v4 syntax (<code>@import "tailwindcss";</code>,
            <code>@theme</code>, <code>@source</code>). Theme tokens are injected automatically.
          </p>
          <textarea
            className="tw-input tw-textarea tw-mono"
            rows={10}
            value={s.inputCss}
            onChange={(e) => useStore.getState().setInputCss(e.target.value)}
          />

          <h3 className="tw-dialog-subtitle">Safelist</h3>
          <p className="tw-dialog-hint">Classes that must exist in the compiled CSS (for dynamic markup).</p>
          <div className="tw-chips">
            {s.safelist.map((c) => (
              <span key={c} className="tw-chip is-removable">
                {c}
                <button onClick={() => useStore.getState().removeSafelistClass(c)} aria-label={`Remove ${c}`}>
                  ✕
                </button>
              </span>
            ))}
          </div>
          <SafelistAdd />

          <h3 className="tw-dialog-subtitle">Global CSS</h3>
          <p className="tw-dialog-hint">Appended after the compiled Tailwind CSS on every page.</p>
          <textarea
            className="tw-input tw-textarea tw-mono"
            rows={8}
            value={project.globalCss}
            onChange={(e) => useStore.getState().setGlobalCss(e.target.value)}
          />

          <h3 className="tw-dialog-subtitle">Global JavaScript</h3>
          <p className="tw-dialog-hint">Exported as assets/app.js on every page. Not run inside the design canvas.</p>
          <textarea
            className="tw-input tw-textarea tw-mono"
            rows={8}
            value={project.globalJs}
            onChange={(e) => useStore.getState().setGlobalJs(e.target.value)}
          />
        </>
      ) : null}

      {tab === "pages" ? (
        <>
          <h3 className="tw-dialog-subtitle">Pages</h3>
          {project.pages.map((p) => (
            <div className="tw-row" key={p.id}>
              <TextInput value={p.name} onChange={(v) => useStore.getState().renamePage(p.id, v)} />
              <code className="tw-badge">{p.fileName}</code>
              <button
                className="tw-button tw-button-ghost"
                onClick={() => useStore.getState().setHomepage(p.id)}
                disabled={p.id === project.homepageId}
              >
                {p.id === project.homepageId ? "Homepage" : "Set as home"}
              </button>
              <IconButton
                title={p.hidden ? "Include in export" : "Hide from export"}
                onClick={() => useStore.getState().togglePageHidden(p.id)}
              >
                <Icons.Eye />
              </IconButton>
            </div>
          ))}
          <button className="tw-button" onClick={() => useStore.getState().addPage()}>
            <Icons.Plus />
            Add page
          </button>
        </>
      ) : null}

      {tab === "about" ? (
        <div className="tw-stack">
          <p>
            <strong>Tailwind Studio</strong> — a native macOS visual website builder powered by Tailwind CSS v4.
          </p>
          <p className="tw-dialog-hint">
            Tailwind CSS is compiled locally (its own v4 compiler runs on your machine); exported sites contain
            real, static CSS. this is an original
            implementation with original branding and an original component library.
          </p>
        </div>
      ) : null}
    </Modal>
  );
}

function ThemeColorsEditor() {
  const colors = (useStore((s) => s.project?.settings.themeColors)) ?? [];
  const [name, setName] = useState("");
  const [value, setValue] = useState("#3b82f6");

  return (
    <>
      <h3 className="tw-dialog-subtitle">Theme colors</h3>
      <p className="tw-dialog-hint">
        Tokens become <code>bg-{"{name}"}</code>, <code>text-{"{name}"}</code>, <code>border-{"{name}"}</code> utilities.
      </p>
      {colors.map((c) => (
        <div className="tw-row" key={c.name}>
          <span className="tw-swatch is-static" style={{ background: c.value }} />
          <code className="tw-badge">{c.name}</code>
          <TextInput value={c.value} onChange={(v) => useStore.getState().addThemeColor(c.name, v)} />
          <IconButton title="Remove" onClick={() => useStore.getState().removeThemeColor(c.name)}>
            <Icons.Trash />
          </IconButton>
        </div>
      ))}
      <div className="tw-row">
        <TextInput value={name} placeholder="name (e.g. brand-500)" onChange={setName} />
        <TextInput value={value} onChange={setValue} />
        <button
          className="tw-button"
          onClick={() => {
            if (/^[a-z0-9-]+$/i.test(name.trim()) && value.trim()) {
              useStore.getState().addThemeColor(name.trim(), value.trim());
              setName("");
            }
          }}
        >
          <Icons.Plus />
          Add
        </button>
      </div>
    </>
  );
}

function ThemeFontAdd() {
  const [name, setName] = useState("");
  const [value, setValue] = useState("");
  return (
    <div className="tw-row">
      <TextInput value={name} placeholder="name (e.g. display)" onChange={setName} />
      <TextInput value={value} placeholder="font stack (e.g. Inter, sans-serif)" onChange={setValue} />
      <button
        className="tw-button"
        onClick={() => {
          if (/^[a-z0-9-]+$/i.test(name.trim()) && value.trim()) {
            useStore.getState().addThemeFont(name.trim(), value.trim());
            setName("");
            setValue("");
          }
        }}
      >
        <Icons.Plus />
        Add
      </button>
    </div>
  );
}

function GoogleFontAdd() {
  const [family, setFamily] = useState("");
  return (
    <div className="tw-row">
      <TextInput value={family} placeholder="Family (e.g. Inter)" onChange={setFamily} />
      <button
        className="tw-button"
        onClick={() => {
          if (family.trim()) {
            useStore.getState().addGoogleFont(family.trim());
            setFamily("");
          }
        }}
      >
        <Icons.Plus />
        Add font
      </button>
    </div>
  );
}

function SafelistAdd() {
  const [token, setToken] = useState("");
  return (
    <div className="tw-row">
      <TextInput
        value={token}
        placeholder="e.g. lg:grid-cols-3"
        onChange={setToken}
      />
      <button
        className="tw-button"
        onClick={() => {
          if (token.trim()) {
            useStore.getState().addSafelistClass(token.trim());
            setToken("");
          }
        }}
      >
        <Icons.Plus />
        Add class
      </button>
    </div>
  );
}
