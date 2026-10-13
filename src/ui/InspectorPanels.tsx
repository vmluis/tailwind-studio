/**
 * Animation panel — presets, timing and triggers for the selected element.
 */

import { useEffect, useMemo, useState } from "react";
import { useStore } from "../state/store";
import {
  ANIMATION_PRESETS,
  DIRECTION_OPTIONS,
  EASING_OPTIONS,
  TRIGGER_OPTIONS,
  animationUtility,
  decodeAnimation,
  type AnimationConfig,
} from "../core/animations";
import { Field, IconButton, NumberInput, Section, Select, TextInput } from "./controls";
import { ColorPicker, SpacingPicker } from "./ColorPicker";
import { EmptyState } from "./controls";
import { Icons } from "./icons";

export function AnimationPanel() {
  const selectedIds = useStore((s) => s.selectedIds);
  const selectedNode = useStore((s) => s.selectedNode());

  const existing = useMemo<AnimationConfig | null>(() => {
    if (!selectedNode) return null;
    for (const cls of selectedNode.classes) {
      const m = cls.match(/animate-\[(.+)\]/);
      if (m?.[1]) {
        const decoded = decodeAnimation(m[1]);
        if (decoded) {
          // Read the trigger back from the LAST variant segment (a class may
          // carry a breakpoint + state, e.g. `md:hover:animate-[...]`).
          const segments = cls.split(":").filter((s) => s.length > 0);
          const last = segments[segments.length - 2];
          if (last === "hover" || last === "focus") decoded.trigger = last;
          else decoded.trigger = "load";
          return decoded;
        }
      }
    }
    const scroll = selectedNode.attrs["data-tw-scroll-anim"];
    if (scroll) {
      const decoded = decodeAnimation(scroll);
      if (decoded) {
        decoded.trigger = "scroll";
        return decoded;
      }
    }
    return null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedNode, selectedIds]);

  const [config, setConfig] = useState<AnimationConfig>(
    existing ?? { ...ANIMATION_PRESETS[0]!.defaults, presetId: ANIMATION_PRESETS[0]!.id, trigger: "load" },
  );
  useEffect(() => {
    if (existing) setConfig(existing);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [existing]);

  if (!selectedNode) {
    return (
      <div className="tw-inspector-empty">
        <div className="tw-empty-title">Nothing selected</div>
        <div className="tw-empty-hint">Select an element on the canvas to animate it.</div>
      </div>
    );
  }

  const patch = (p: Partial<AnimationConfig>): void => setConfig((c) => ({ ...c, ...p }));

  return (
    <div className="tw-inspector">
      <div className="tw-inspector-header">
        <span className="tw-chip-tw">{selectedNode.tag}</span>
        <span className="tw-inspector-hint">animation</span>
      </div>

      <Section title="Preset">
        <div className="tw-anim-grid">
          {ANIMATION_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              className={`tw-anim-preset${config.presetId === preset.id ? " is-active" : ""}`}
              onClick={() => patch({ presetId: preset.id })}
              title={preset.name}
            >
              {preset.name}
            </button>
          ))}
        </div>
      </Section>

      <Section title="Timing">
        <div className="tw-anim-row">
          <Field label="Duration (s)">
            <NumberInput
              value={String(config.duration)}
              onChange={(v) => patch({ duration: Math.max(0, Number(v) || 0) })}
            />
          </Field>
          <Field label="Delay (s)">
            <NumberInput
              value={String(config.delay)}
              onChange={(v) => patch({ delay: Math.max(0, Number(v) || 0) })}
            />
          </Field>
        </div>
        <Field label="Easing">
          <Select
            value={config.easing}
            onChange={(v) => patch({ easing: v })}
            options={EASING_OPTIONS}
          />
        </Field>
        <div className="tw-anim-row">
          <Field label="Iterations">
            <Select
              value={config.iterations}
              onChange={(v) => patch({ iterations: v })}
              options={[
                { value: "1", label: "1" },
                { value: "2", label: "2" },
                { value: "3", label: "3" },
                { value: "infinite", label: "Infinite" },
              ]}
            />
          </Field>
          <Field label="Direction">
            <Select
              value={config.direction}
              onChange={(v) => patch({ direction: v })}
              options={DIRECTION_OPTIONS}
            />
          </Field>
        </div>
        <Field label="Trigger">
          <Select
            value={config.trigger}
            onChange={(v) => patch({ trigger: v })}
            options={TRIGGER_OPTIONS}
          />
        </Field>
      </Section>

      <Section title="Preview & apply">
        <div className="tw-component-actions">
          <button
            className="tw-button tw-button-primary"
            onClick={() => useStore.getState().applyAnimation(selectedNode.id, config)}
          >
            <Icons.Plus />
            Apply animation
          </button>
          <button
            className="tw-button"
            onClick={() => useStore.getState().replayAnimation(selectedNode.id)}
            title="Restart the animation on the canvas"
          >
            <Icons.Redo />
            Replay
          </button>
          {existing ? (
            <button className="tw-button tw-button-ghost" onClick={() => useStore.getState().removeAnimation(selectedNode.id)}>
              Remove
            </button>
          ) : null}
        </div>
        <p className="tw-inspector-hint">
          Keyframes are stored in the project CSS and ship with exports. Applied utility:
          <code className="tw-badge"> {(config.trigger === "load" ? "" : `${config.trigger}:`) + animationUtility(config).base}</code>
        </p>
      </Section>
    </div>
  );
}

/** Tokens panel — design tokens shared across the project. */
export function TokensPanel() {
  const project = useStore((s) => s.project);
  const [colorName, setColorName] = useState("");
  const [colorValue, setColorValue] = useState("#0ea5e9");
  const [fontName, setFontName] = useState("");
  const [fontValue, setFontValue] = useState("Inter, sans-serif");
  const [spaceName, setSpaceName] = useState("");
  const [spaceValue, setSpaceValue] = useState("2.5rem");
  const [varName, setVarName] = useState("");
  const [varValue, setVarValue] = useState("");

  if (!project) return <EmptyState title="No project" />;
  const s = project.settings;

  return (
    <div className="tw-inspector">
      <div className="tw-inspector-header">
        <span className="tw-inspector-hint">Design tokens</span>
      </div>
      <p className="tw-inspector-hint">
        Tokens become Tailwind utilities across the whole project: colors → <code>bg-*</code>,{" "}
        <code>text-*</code>, <code>border-*</code>; spacing → <code>p-*</code>, <code>m-*</code>,{" "}
        <code>gap-*</code>; CSS variables → <code>bg-(--name)</code>.
      </p>

      <Section title={`Colors (${s.themeColors.length})`}>
        {s.themeColors.map((c) => (
          <div className="tw-row" key={c.name}>
            <code className="tw-badge">{c.name}</code>
            <ColorPicker value={c.value} onChange={(v) => useStore.getState().addThemeColor(c.name, v)} collapsible />
            <IconButton title="Remove" onClick={() => useStore.getState().removeThemeColor(c.name)}>
              <Icons.Trash />
            </IconButton>
          </div>
        ))}
        <div className="tw-row">
          <TextInput value={colorName} placeholder="brand-500" onChange={setColorName} />
          <ColorPicker value={colorValue} onChange={setColorValue} />
          <button
            className="tw-button"
            onClick={() => {
              if (/^[a-z0-9-]+$/i.test(colorName.trim()) && colorValue.trim()) {
                useStore.getState().addThemeColor(colorName.trim(), colorValue.trim());
                setColorName("");
              }
            }}
          >
            <Icons.Plus />
            Add
          </button>
        </div>
      </Section>

      <Section title={`Spacing (${s.themeSpacing.length})`}>
        {s.themeSpacing.map((t) => (
          <div className="tw-row" key={t.name}>
            <code className="tw-badge">{t.name}</code>
            <SpacingPicker value={t.value} onChange={(v) => useStore.getState().addSpacingToken(t.name, v)} />
            <IconButton title="Remove" onClick={() => useStore.getState().removeSpacingToken(t.name)}>
              <Icons.Trash />
            </IconButton>
          </div>
        ))}
        <div className="tw-row">
          <TextInput value={spaceName} placeholder="gutter" onChange={setSpaceName} />
          <SpacingPicker value={spaceValue} onChange={setSpaceValue} />
          <button
            className="tw-button"
            onClick={() => {
              if (/^[a-z0-9-]+$/i.test(spaceName.trim()) && spaceValue.trim()) {
                useStore.getState().addSpacingToken(spaceName.trim(), spaceValue.trim());
                setSpaceName("");
              }
            }}
          >
            <Icons.Plus />
            Add
          </button>
        </div>
      </Section>

      <Section title={`Fonts (${s.themeFonts.length})`}>
        {s.themeFonts.map((f) => (
          <div className="tw-row" key={f.name}>
            <code className="tw-badge">font-{f.name}</code>
            <TextInput value={f.value} onChange={(v) => useStore.getState().addThemeFont(f.name, v)} />
            <IconButton title="Remove" onClick={() => useStore.getState().removeThemeFont(f.name)}>
              <Icons.Trash />
            </IconButton>
          </div>
        ))}
        <div className="tw-row">
          <TextInput value={fontName} placeholder="display" onChange={setFontName} />
          <TextInput value={fontValue} onChange={setFontValue} />
          <button
            className="tw-button"
            onClick={() => {
              if (/^[a-z0-9-]+$/i.test(fontName.trim()) && fontValue.trim()) {
                useStore.getState().addThemeFont(fontName.trim(), fontValue.trim());
                setFontName("");
              }
            }}
          >
            <Icons.Plus />
            Add
          </button>
        </div>
        <button className="tw-button tw-button-ghost" onClick={() => useStore.getState().setDialog("fonts", true)}>
          <Icons.Plus />
          Browse Google Fonts…
        </button>
      </Section>

      <Section title={`CSS variables (${s.themeVars.length})`}>
        {s.themeVars.map((v) => (
          <div className="tw-row" key={v.name}>
            <code className="tw-badge">--{v.name}</code>
            {/^#[0-9a-fA-F]{3,8}$/.test(v.value) ? (
              <ColorPicker value={v.value} onChange={(val) => useStore.getState().addVarToken(v.name, val)} collapsible />
            ) : (
              <TextInput value={v.value} onChange={(val) => useStore.getState().addVarToken(v.name, val)} />
            )}
            <IconButton title="Remove" onClick={() => useStore.getState().removeVarToken(v.name)}>
              <Icons.Trash />
            </IconButton>
          </div>
        ))}
        <div className="tw-row">
          <TextInput value={varName} placeholder="shadow-card" onChange={setVarName} />
          <TextInput value={varValue} placeholder="0 4px 12px rgb(0 0 0 / 0.15)" onChange={setVarValue} />
          <button
            className="tw-button"
            onClick={() => {
              if (/^[a-z0-9-]+$/i.test(varName.trim()) && varValue.trim()) {
                useStore.getState().addVarToken(varName.trim(), varValue.trim());
                setVarName("");
              }
            }}
          >
            <Icons.Plus />
            Add
          </button>
        </div>
      </Section>
    </div>
  );
}
