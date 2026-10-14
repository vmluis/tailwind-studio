/**
 * Properties inspector — utility-aware editing of the selected element.
 *
 * Sections are driven by the Tailwind utility specs (layout, spacing,
 * typography, …). Variant chips above the sections choose the breakpoint and
 * state variants that edits apply to.
 */

import { useEffect, useMemo, useState } from "react";
import { useStore } from "../state/store";
import { readProperty } from "../core/inspector";
import { findBackgroundImage, readBackgroundEffect, BG_EFFECT_CLASSES } from "../core/bgFx";
import { UTILITY_SPECS, type SectionId, type UtilitySpec } from "../core/specs";
import { DEFAULT_PALETTE, swatchColor } from "../core/colors";
import { isElementNode, type EditorNode } from "../core/types";
import { getAssetDataUrlCached } from "../state/assets";
import { Field, IconButton, NumberInput, Section, Select, TextInput, Toggle } from "./controls";
import { serializeBodyContent } from "../core/serialize";
import { AnimationPanel, TokensPanel } from "./InspectorPanels";
import { Icons } from "./icons";

const BREAKPOINT_CHIPS = ["sm", "md", "lg", "xl", "2xl"] as const;
const STATE_CHIPS = [
  "hover",
  "focus",
  "focus-visible",
  "active",
  "disabled",
  "dark",
  "group-hover",
  "group-focus",
  "peer-focus",
] as const;

export function Inspector() {
  const rightTab = useStore((s) => s.rightTab);
  return (
    <div className="tw-panel tw-panel-right">
      <div className="tw-panel-tabs" role="tablist">
        {(["design", "animation", "attributes", "code", "tokens"] as const).map((tab) => (
          <button
            key={tab}
            role="tab"
            aria-selected={rightTab === tab}
            className={`tw-panel-tab${rightTab === tab ? " is-active" : ""}`}
            onClick={() => useStore.getState().setUi({ rightTab: tab })}
          >
            {tab === "design"
              ? "Design"
              : tab === "animation"
                ? "Animation"
                : tab === "attributes"
                  ? "Attributes"
                  : tab === "code"
                    ? "Code"
                    : "Tokens"}
          </button>
        ))}
      </div>
      {rightTab === "design" ? (
        <DesignTab />
      ) : rightTab === "animation" ? (
        <AnimationPanel />
      ) : rightTab === "attributes" ? (
        <AttributesTab />
      ) : rightTab === "code" ? (
        <CodePanel />
      ) : (
        <TokensPanel />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Design tab
// ---------------------------------------------------------------------------

function DesignTab() {
  const selectedNode = useStore((s) => s.selectedNode());
  const selectedIds = useStore((s) => s.selectedIds);
  const activeVariants = useStore((s) => s.activeVariants);
  const inspectorSection = useStore((s) => s.inspectorSection);

  const node = selectedNode;

  return (
    <div className="tw-inspector">
      {selectedIds.length === 0 ? (
        <div className="tw-inspector-empty">
          <Icons.Cursor />
          <div className="tw-empty-title">Nothing selected</div>
          <div className="tw-empty-hint">Click an element on the canvas to edit its Tailwind styles.</div>
        </div>
      ) : selectedIds.length > 1 ? (
        <div className="tw-inspector-multi">
          <div className="tw-inspector-multi-title">{selectedIds.length} elements selected</div>
          <p className="tw-inspector-hint">
            Styling edits apply to every selected element. Select a single element to edit attributes, text and content.
          </p>
        </div>
      ) : null}

      {node ? (
        <div className="tw-inspector-header">
          <span className="tw-chip-tw">{node.tag}</span>
          {node.label ? <span className="tw-inspector-label">{node.label}</span> : null}
        </div>
      ) : null}

      <ContentSection node={node} />
      <ComponentSection node={node} />

      <VariantChips node={node} />

      <div className="tw-inspector-sections">
        {(["layout", "sizing", "spacing", "typography", "background", "border", "effects"] as SectionId[]).map(
          (section) => (
            <Section
              key={section}
              title={SECTION_TITLES[section]}
              defaultOpen={section === inspectorSection}
              right={
                <span
                  className="tw-section-pin"
                  role="button"
                  tabIndex={0}
                  title="Open this section by default"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    useStore.getState().setUi({ inspectorSection: section });
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") useStore.getState().setUi({ inspectorSection: section });
                  }}
                >
                  <Icons.Pin active={inspectorSection === section} />
                </span>
              }
            >
              {UTILITY_SPECS.filter((s) => s.section === section).map((spec) => (
                <SpecRow key={spec.id} spec={spec} node={node} variants={activeVariants} />
              ))}
            </Section>
          ),
        )}
      </div>
    </div>
  );
}

const SECTION_TITLES: Record<SectionId, string> = {
  layout: "Layout",
  sizing: "Sizing",
  spacing: "Spacing",
  typography: "Typography",
  background: "Background",
  border: "Border",
  effects: "Effects",
  other: "Other",
};

function VariantChips({ node }: { node: EditorNode | null }) {
  const activeVariants = useStore((s) => s.activeVariants);
  const toggleVariant = useStore((s) => s.toggleVariant);
  return (
    <div className="tw-variants">
      <span className="tw-variants-label">Variants</span>
      <div className="tw-variants-chips">
        {BREAKPOINT_CHIPS.map((bp) => (
          <button
            key={bp}
            className={`tw-chip${activeVariants.includes(bp) ? " is-active" : ""}`}
            onClick={() => toggleVariant(bp)}
            title={`Edit ${bp}: and larger`}
          >
            {bp}
          </button>
        ))}
      </div>
      <div className="tw-variants-chips">
        {STATE_CHIPS.map((st) => (
          <button
            key={st}
            className={`tw-chip${activeVariants.includes(st) ? " is-active" : ""}`}
            onClick={() => toggleVariant(st)}
            title={`Edit ${st}: utilities`}
          >
            {st}
          </button>
        ))}
      </div>
      {activeVariants.length > 0 ? (
        <button className="tw-variants-clear" onClick={() => useStore.getState().setActiveVariants([])}>
          Reset to base
        </button>
      ) : null}
      <div className="tw-variants-chips">
        <span className="tw-variants-label" title="Marker classes for group/peer patterns">
          Markers
        </span>
        <button
          className={`tw-chip${nodeHasClass(node, "group") ? " is-active" : ""}`}
          onClick={() => toggleMarkerClass(node, "group")}
          title="Mark this element as a group (ancestor of group-hover targets)"
        >
          group
        </button>
        <button
          className={`tw-chip${nodeHasClass(node, "peer") ? " is-active" : ""}`}
          onClick={() => toggleMarkerClass(node, "peer")}
          title="Mark this element as a peer (sibling of peer-* targets)"
        >
          peer
        </button>
      </div>
    </div>
  );
}

/** True when the (single) selected element carries a plain marker class. */
function nodeHasClass(node: EditorNode | null, cls: string): boolean {
  return !!node && node.classes.includes(cls);
}

/** Adds/removes a plain marker class on the selected element. */
function toggleMarkerClass(node: EditorNode | null, cls: string): void {
  if (!node) return;
  const has = node.classes.includes(cls);
  useStore.getState().setClassesOf(
    node.id,
    has ? node.classes.filter((c) => c !== cls) : [...node.classes, cls],
  );
}

// ---------------------------------------------------------------------------
// Content & component sections
// ---------------------------------------------------------------------------

function ContentSection({ node }: { node: EditorNode | null }) {
  const [text, setText] = useState("");

  const textChild = node?.children.find((c) => c.tag === "#text") ?? null;
  const [labelDraft, setLabelDraft] = useState("");
  useEffect(() => {
    setText(textChild?.attrs["value"] ?? "");
    setLabelDraft(node?.label ?? "");
  }, [textChild?.id, textChild?.attrs["value"], node?.id, node?.label]);

  if (!node || !isElementNode(node)) return null;

  return (
    <Section title="Content" defaultOpen>
      <Field label="Label (outline)">
        <TextInput
          value={node.label ?? ""}
          placeholder={node.tag}
          onChange={setLabelDraft}
          onCommit={() => useStore.getState().setLabel(node.id, labelDraft)}
        />
      </Field>
      {textChild ? (
        <Field label="Text">
          <TextInput
            value={text}
            multiline
            rows={3}
            onChange={setText}
            onCommit={() => textChild && useStore.getState().setTextOf(node.id, text)}
          />
        </Field>
      ) : null}
      {node.tag === "img" && node.attrs["src"] ? (
        <img
          className="tw-content-preview"
          src={resolveAssetUrl(node.attrs["src"] ?? "")}
          alt=""
        />
      ) : null}
    </Section>
  );
}

function resolveAssetUrl(src: string): string {
  const state = useStore.getState();
  if (!src || /^(https?:|data:)/i.test(src)) return src;
  const projectDir = state.projectDir;
  if (!projectDir) return src;
  // Synchronous cache read (populated by the asset service).
  const cached = getAssetDataUrlCached(projectDir, src);
  return cached || src;
}


// ---------------------------------------------------------------------------

function ComponentSection({ node }: { node: EditorNode | null }) {
  const project = useStore((s) => s.project);
  if (!node?.componentInstanceId || !project) return null;
  const def = project.components.find((c) => c.id === node.componentInstanceId);
  if (!def) return null;

  let props: Record<string, string> = {};
  try {
    props = JSON.parse(node.attrs["data-twprops"] ?? "{}") as Record<string, string>;
  } catch {
    props = {};
  }

  return (
    <Section title={`Component: ${def.name}`} defaultOpen>
      <div className="tw-component-instance">
        {def.props.map((prop) => (
          <Field key={prop.id} label={prop.name}>
            <TextInput
              value={props[prop.id] ?? prop.defaultValue}
              onChange={(v) => {
                useStore.getState().setComponentPropValue(node.id, prop.id, v);
              }}
            />
          </Field>
        ))}
        {def.props.length === 0 ? <p className="tw-inspector-hint">This component has no editable properties.</p> : null}
        <div className="tw-component-actions">
          <button className="tw-button" onClick={() => useStore.getState().syncComponentInstances(def.id)}>
            Update all instances
          </button>
          <button className="tw-button tw-button-ghost" onClick={() => useStore.getState().detachInstance(node.id)}>
            Detach
          </button>
        </div>
      </div>
    </Section>
  );
}

// ---------------------------------------------------------------------------
// Spec rows
// ---------------------------------------------------------------------------

function SpecRow({
  spec,
  node,
  variants,
}: {
  spec: UtilitySpec;
  node: EditorNode | null;
  variants: string[];
}) {
  const [side, setSide] = useState(spec.defaultSide ?? "all");

  const read = node && isElementNode(node) ? readProperty(node.classes, spec, variants, side) : null;
  const value = read?.value ?? null;
  const inherited = read?.inheritedFrom ?? null;

  const apply = (value: string | null): void => {
    if (!node) return;
    // Familias multiclase: se escriben con acciones dedicadas del store en
    // lugar del genérico writeProperty (la imagen y el efecto coordinan una
    // capa ::before).
    if (spec.id === "bgImage") {
      useStore.getState().setBackgroundImage(node.id, value);
      return;
    }
    if (spec.id === "bgFx") {
      useStore.getState().setBackgroundEffect(node.id, value);
      return;
    }
    useStore.getState().applyUtility(spec.id, side, value);
  };

  const sides = spec.prefixMap ? Object.keys(spec.prefixMap) : null;

  // Summary of the other sides that DO have values: a spacing row defaulting
  // to "All sides" otherwise looks unsynced after a single-edge drag
  // (e.g. `pb-22` from dragging the bottom handle).
  const sideSummary = useMemo(() => {
    if (!node || !isElementNode(node) || !sides || value !== null) return null;
    const parts: string[] = [];
    for (const s of sides) {
      if (s === side) continue;
      const r = readProperty(node.classes, spec, variants, s);
      if (r.value !== null) parts.push(`${(SIDE_LABELS[s] ?? s).toLowerCase()} ${r.value}`);
    }
    return parts.length > 0 ? parts.join(" · ") : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [node, spec, variants, side, value, sides]);





  return (
    <div className="tw-spec-row">
      <div className="tw-spec-head">
        <span className="tw-spec-label" title={spec.docs}>{spec.label}</span>
        {sides && sides.length > 1 ? (
          <Select
            value={side}
            onChange={setSide}
            options={sides.map((s) => ({ value: s, label: SIDE_LABELS[s] ?? s }))}
          />
        ) : null}
      </div>
      <SpecControl spec={spec} value={value} inherited={inherited} apply={apply} />
      {sideSummary ? <span className="tw-spec-sidesummary">set: {sideSummary}</span> : null}
    </div>
  );
}

const SIDE_LABELS: Record<string, string> = {
  all: "All",
  x: "X",
  y: "Y",
  t: "Top",
  r: "Right",
  b: "Bottom",
  l: "Left",
  tl: "Top-left",
  tr: "Top-right",
  br: "Bottom-right",
  bl: "Bottom-left",
};

const BG_EFFECT_LABELS: Record<string, string> = {
  "before:blur-sm": "Blur · sm",
  "before:blur-md": "Blur · md",
  "before:blur-lg": "Blur · lg",
  "before:blur-xl": "Blur · xl",
  "before:drop-shadow-sm": "Shadow · sm",
  "before:drop-shadow-md": "Shadow · md",
  "before:drop-shadow-lg": "Shadow · lg",
};

function SpecControl({
  spec,
  value,
  inherited,
  apply,
}: {
  spec: UtilitySpec;
  value: string | null;
  inherited: string | null;
  apply: (value: string | null) => void;
}) {
  const project = useStore((s) => s.project);
  const selectedNode = useStore((s) => s.selectedNode());
  const [draft, setDraft] = useState<string>(value ?? "");
  useEffect(() => {
    setDraft(value ?? "");
  }, [value]);

  // ---- efectos sobre la imagen de fondo (capa ::before) ----
  if (spec.id === "bgFx") {
    const classes = selectedNode?.classes ?? [];
    const hasImage = findBackgroundImage(classes) !== null;
    const current = readBackgroundEffect(classes);
    if (!hasImage) {
      return <p className="tw-spec-hint">Set a background image first.</p>;
    }
    return (
      <Select
        value={current}
        onChange={(v) => apply(v === "" ? null : v)}
        allowEmpty
        emptyLabel="None"
        options={BG_EFFECT_CLASSES.map((token) => ({
          value: token,
          label: BG_EFFECT_LABELS[token] ?? token,
        }))}
      />
    );
  }

  // ---- imagen de fondo desde un asset del proyecto ----
  // (familias con selector de asset: se implementan en la spec como
  //  matchBase/buildBase sobre bg-[url(...)])
  if (spec.id === "bgImage") {
    const imageAssets = (project?.assets ?? []).filter(
      (a) => a.kind === "image" || a.kind === "svg",
    );
    return (
      <div className="tw-color-control">
        <Select
          value={value}
          onChange={(v) => apply(v === "" ? null : v)}
          allowEmpty
          emptyLabel="No background image"
          options={withCurrentValue(
            imageAssets.map((a) => ({ value: a.name, label: a.name })),
            value,
          )}
        />
        {value ? (
          <IconButton title="Clear background image" onClick={() => apply(null)}>
            <Icons.X />
          </IconButton>
        ) : null}
      </div>
    );
  }

  // ---- color control ----
  if (spec.scale === "color") {
    const themeColors = project?.settings.themeColors ?? [];
    return (
      <div className="tw-color-control">
        <div className="tw-color-swatches">
          {themeColors.map((c) => (
            <button
              key={c.name}
              className={`tw-swatch${value === c.name ? " is-active" : ""}`}
              style={{ background: c.value }}
              title={c.name}
              onClick={() => apply(value === c.name ? null : c.name)}
            />
          ))}
          {DEFAULT_PALETTE.filter((c) => c.group !== "base").map((c) => (
            <button
              key={c.name}
              className={`tw-swatch${value === c.name ? " is-active" : ""}`}
              style={{ background: swatchColor(c.name) }}
              title={c.name}
              onClick={() => apply(value === c.name ? null : c.name)}
            />
          ))}
        </div>
        <div className="tw-color-row">
          <TextInput
            value={draft}
            placeholder="e.g. brand-500 or #3b82f6"
            onChange={setDraft}
            onCommit={() => apply(draft.trim() === "" ? null : draft.trim())}
          />
          {value ? (
            <IconButton title="Clear" onClick={() => apply(null)}>
              <Icons.X />
            </IconButton>
          ) : null}
        </div>
      </div>
    );
  }

  // ---- keyword select ----
  if (spec.keywords && !spec.scale) {
    return (
      <Select
        value={value}
        onChange={(v) => apply(v === "" ? null : v)}
        allowEmpty
        emptyLabel="Not set"
        options={withCurrentValue(
          (spec.keywords ?? []).map((k) => ({ value: k.value, label: k.label ?? k.value })),
          value,
        )}
      />
    );
  }

  // ---- scaled number values ----
  if (spec.scale) {
    const scaleOptions = scaleOptionsFor(spec, project?.settings.themeColors.map((c) => c.name) ?? []);
    return (
      <div className="tw-scale-control">
        <Select
          value={value}
          onChange={(v) => apply(v === "" ? null : v)}
          allowEmpty
          emptyLabel="Not set"
          options={withCurrentValue(scaleOptions, value)}
        />
        <div className="tw-scale-custom">
          <NumberInput
            value={draft}
            placeholder="Custom (4, 13px, 50%, auto)"
            onChange={setDraft}
            onCommit={() => apply(draft.trim() === "" ? null : draft.trim())}
          />
          {value ? (
            <IconButton title="Clear" onClick={() => apply(null)}>
              <Icons.X />
            </IconButton>
          ) : null}
        </div>
        {inherited ? <span className="tw-spec-inherited">inherits {inherited}</span> : null}
      </div>
    );
  }

  return null;
}

/**
 * Ensures the select can display the element's current value even when it is
 * outside the preset scale (e.g. `pb-22` after dragging a spacing handle) —
 * otherwise the dropdown shows empty and the edit looks unsynced.
 */
function withCurrentValue(
  options: { value: string; label: string }[],
  current: string | null,
): { value: string; label: string }[] {
  if (current === null || current === "") return options;
  if (options.some((o) => o.value === current)) return options;
  return [...options, { value: current, label: `${current} (custom)` }];
}

/**
 * Opciones del desplegable numé/defracción de una spec. Exportada para que
 * el test de especificación Tailwind (e2e) recorra exactamente lo que la UI
 * puede emitir.
 */
export function scaleOptionsFor(spec: UtilitySpec, themeColorNames: string[]): { value: string; label: string }[] {
  const out: { value: string; label: string }[] = [];
  if (spec.keywords) {
    for (const k of spec.keywords) out.push({ value: k.value, label: k.label ?? k.value });
  }
  switch (spec.scale) {
    case "spacing": {
      const steps = ["0", "0.5", "1", "1.5", "2", "3", "4", "5", "6", "8", "10", "12", "16", "20", "24"];
      for (const s of steps) out.push({ value: s, label: s === "0" ? "0" : s });
      // `auto` solo existe para margin (m/mx/my-auto) e inset (inset-auto);
      // padding y gap no tienen auto en CSS/Tailwind.
      if (["margin", "inset"].includes(spec.id) && ["all", "x", "y"].includes(spec.defaultSide ?? "all")) {
        out.push({ value: "auto", label: "auto" });
      }
      out.push({ value: "px", label: "1px" });
      break;
    }
    case "fraction": {
      out.push({ value: "1/2", label: "50%" }, { value: "1/3", label: "33%" }, { value: "2/3", label: "66%" },
        { value: "1/4", label: "25%" }, { value: "3/4", label: "75%" }, { value: "full", label: "100%" },
        { value: "screen", label: "100vw" }, { value: "auto", label: "auto" }, { value: "min", label: "min-content" },
        { value: "max", label: "max-content" }, { value: "fit", label: "fit-content" });
      // `max-w-auto`/`max-h-auto` no son utilidades de Tailwind: la opción
      // «auto» solo se ofrece donde tiene sentido (width/height/min-*).
      if (spec.id.startsWith("max")) {
        const idx = out.findIndex((o) => o.value === "auto");
        if (idx !== -1) out.splice(idx, 1);
      }
      break;
    }
    case "number": {
      for (const n of [0, 5, 10, 20, 25, 30, 40, 50, 60, 70, 75, 80, 90, 95, 100]) {
        out.push({ value: String(n), label: String(n) });
      }
      break;
    }
    case "zIndex": {
      for (const n of [0, 10, 20, 30, 40, 50]) out.push({ value: String(n), label: String(n) });
      out.push({ value: "auto", label: "auto" });
      break;
    }
    case "ringWidth": {
      out.push({ value: "inset", label: "inset" });
      break;
    }
    case "fontSize":
      break;
    case "fontWeight":
      break;
    case "leading":
      for (const n of [3, 4, 5, 6, 7, 8, 9, 10]) out.push({ value: String(n), label: String(n) });
      break;
    case "tracking":
      out.push({ value: "0.1em", label: "0.1em" }, { value: "0.2em", label: "0.2em" });
      break;
    case "gridCols":
      break;
    case "length": {
      // Sin «px»: `rounded-px`, `aspect-px`, `rotate-px` y `translate-x-px`
      // NO existen en Tailwind v4 (verificado contra el runtime del proyecto).
      break;
    }
    default:
      break;
  }
  if (themeColorNames.length > 0 && spec.scale === "color") {
    for (const n of themeColorNames) out.push({ value: n, label: n });
  }
  // Dedupe (keywords and scales can overlap for sizing specs).
  const seen = new Set<string>();
  return out.filter((o) => (seen.has(o.value) ? false : (seen.add(o.value), true)));
}

// ---------------------------------------------------------------------------
// Attributes tab
// ---------------------------------------------------------------------------

function AttributesTab() {
  const selectedNode = useStore((s) => s.selectedNode());
  const selectedIds = useStore((s) => s.selectedIds);
  const [newAttr, setNewAttr] = useState("");

  const node = selectedNode;
  const attrs = useMemo(() => (node ? Object.entries(node.attrs).filter(([k]) => k !== "__rawContent") : []), [node]);

  // Fallbacks live outside selectors to keep snapshots stable.
  const projectAssets = (useStore((s) => s.project?.assets)) ?? [];
  // NOTE: never build arrays inside a Zustand selector — useSyncExternalStore
  // would see a new snapshot on every render (React error #185, "Maximum
  // update depth exceeded"). Select the stable reference; derive afterwards.
  const projectPages = ((useStore((s) => s.project?.pages)) ?? []).filter((p) => !p.hidden);
  const href = node?.tag === "a" ? node.attrs["href"] : undefined;
  const deadLink =
    typeof href === "string" &&
    href !== "" &&
    !/^(https?:|mailto:|tel:|#|data:)/i.test(href) &&
    !projectPages.some((p) => p.fileName === href.split("#")[0]);

  if (!node || !isElementNode(node)) {
    return selectedIds.length > 0 ? (
      <div className="tw-inspector-empty">
        <div className="tw-empty-title">Multiple elements</div>
        <div className="tw-empty-hint">Select a single element to edit attributes.</div>
      </div>
    ) : (
      <div className="tw-inspector-empty">
        <div className="tw-empty-title">Nothing selected</div>
      </div>
    );
  }

  return (
    <div className="tw-inspector">
      <div className="tw-inspector-header">
        <span className="tw-chip-tw">{node.tag}</span>
        <span className="tw-inspector-hint">attributes</span>
      </div>

      <Section title="Common attributes">
        {node.tag === "a" ? (
          <Field label="href">
            <TextInput value={node.attrs["href"] ?? ""} placeholder="https://… or page.html" onChange={(v) => useStore.getState().setAttr("href", v)} />
            <Select
              value={null}
              allowEmpty
              emptyLabel="Link to a page in this project…"
              onChange={(v) => v && useStore.getState().setAttr("href", v)}
              options={projectPages.map((p) => ({ value: p.fileName, label: p.name }))}
            />
            {deadLink ? <span className="tw-field-hint is-error">No page named “{node.attrs["href"]}” exists in this project.</span> : null}
          </Field>
        ) : null}
        {node.tag === "img" ? (
          <>
            <Field label="src">
              <Select
                value={projectAssets.some((a) => a.name === node.attrs["src"]) ? node.attrs["src"]! : null}
                onChange={(v) => useStore.getState().setAttr("src", v)}
                allowEmpty
                emptyLabel="External URL"
                options={projectAssets.map((a) => ({ value: a.name, label: a.name }))}
              />
              <TextInput
                value={node.attrs["src"] ?? ""}
                placeholder="assets/photo.jpg or https://…"
                onChange={(v) => useStore.getState().setAttr("src", v)}
              />
            </Field>
            <Field label="alt" hint="Describe the image for screen readers.">
              <TextInput value={node.attrs["alt"] ?? ""} onChange={(v) => useStore.getState().setAttr("alt", v)} />
            </Field>
          </>
        ) : null}
        <Field label="id">
          <TextInput value={node.attrs["id"] ?? ""} onChange={(v) => useStore.getState().setAttr("id", v)} />
        </Field>
        <Field label="title">
          <TextInput value={node.attrs["title"] ?? ""} onChange={(v) => useStore.getState().setAttr("title", v)} />
        </Field>
        <Field label="role">
          <TextInput value={node.attrs["role"] ?? ""} onChange={(v) => useStore.getState().setAttr("role", v)} />
        </Field>
      </Section>

      <Section title={`All attributes (${attrs.length})`}>
        {attrs.map(([name, value]) => (
          <div className="tw-attr-row" key={name}>
            <span className="tw-attr-name" title={name}>{name}</span>
            <TextInput value={value} onChange={(v) => useStore.getState().setAttr(name, v)} />
            <IconButton title={`Remove ${name}`} onClick={() => useStore.getState().setAttr(name, null)}>
              <Icons.X />
            </IconButton>
          </div>
        ))}
        {attrs.length === 0 ? <p className="tw-inspector-hint">No attributes set.</p> : null}
        <div className="tw-attr-add">
          <TextInput value={newAttr} placeholder="Attribute name" onChange={setNewAttr} />
          <button
            className="tw-button"
            onClick={() => {
              const name = newAttr.trim().toLowerCase();
              if (name && /^[a-z-][a-z0-9-]*$/.test(name)) {
                useStore.getState().setAttr(name, "");
                setNewAttr("");
              }
            }}
          >
            Add
          </button>
        </div>
      </Section>

      <Section title="Element">
        <div className="tw-attr-row">
          <Toggle
            checked={!!node.locked}
            onChange={() => useStore.getState().toggleLock(node.id)}
            label="Locked (blocks move/delete)"
          />
        </div>
        <Field label="Class list" hint="Raw class attribute — edits sync with the Design tab.">
          <TextInput
            value={node.classes.join(" ")}
            multiline
            rows={3}
            onChange={(v) => {
              const tokens = v.split(/\s+/).filter((t) => t.length > 0);
              useStore.getState().setClassesOf(node.id, tokens);
            }}
          />
        </Field>
      </Section>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Code tab (HTML / CSS / JS)
// ---------------------------------------------------------------------------

export function CodePanel() {
  const codeTab = useStore((s) => s.codeTab);
  const page = useStore((s) => s.activePage());
  const [htmlDraft, setHtmlDraft] = useState("");
  const htmlDraftRef = useRef(htmlDraft);
  htmlDraftRef.current = htmlDraft;

  const serialized = useMemo(
    () => (page ? serializeTabHtml(page) : ""),
    [page],
  );

  const cssDraft = page?.css ?? "";
  const jsDraft = page?.js ?? "";

  const [cssDraftState, setCssDraftState] = useState(cssDraft);
  const [jsDraftState, setJsDraftState] = useState(jsDraft);
  const [dirtySrc, setDirtySrc] = useState(false);

  useEffect(() => {
    setHtmlDraft(serialized);
    setDirtySrc(false);
  }, [serialized]);

  useEffect(() => {
    setCssDraftState(cssDraft);
    setDirtySrc(false);
  }, [cssDraft]);

  useEffect(() => {
    setJsDraftState(jsDraft);
    setDirtySrc(false);
  }, [jsDraft]);

  const applyHtml = (): void => {
    const ok = useStore.getState().applyPageHtml(htmlDraftRef.current);
    if (ok) {
      setDirtySrc(false);
      useStore.getState().setStatus("Applied HTML changes to the document.", "success");
    }
  };

  return (
    <div className="tw-code-tab">
      <div className="tw-code-toolbar">
        <div className="tw-panel-tabs">
          {(["html", "css", "js"] as const).map((tab) => (
            <button
              key={tab}
              className={`tw-panel-tab${codeTab === tab ? " is-active" : ""}`}
              onClick={() => useStore.getState().setUi({ codeTab: tab })}
            >
              {tab.toUpperCase()}
              {tab === "html" && dirtySrc ? " •" : ""}
            </button>
          ))}
        </div>
        {codeTab === "html" ? (
          <button className="tw-button" onClick={applyHtml} disabled={!dirtySrc} title="Apply HTML edits to the document (Cmd+S)">
            Apply
          </button>
        ) : (
          <button
            className="tw-button"
            onClick={() => {
              if (codeTab === "css") {
                useStore.getState().setPageCss(useStore.getState().activePage()!.id, cssDraftState);
              } else {
                useStore.getState().setPageJs(useStore.getState().activePage()!.id, jsDraftState);
              }
              setDirtySrc(false);
              useStore.getState().setStatus("Saved source changes.", "success");
            }}
            disabled={!dirtySrc}
          >
            Apply
          </button>
        )}
      </div>
      {codeTab === "html" ? (
        <CodeEditor
          value={htmlDraft}
          language="html"
          onChange={(v) => {
            setHtmlDraft(v);
            htmlDraftRef.current = v;
            setDirtySrc(v !== serialized);
          }}
        />
      ) : codeTab === "css" ? (
        <CodeEditor
          value={cssDraftState}
          language="css"
          onChange={(v) => {
            setCssDraftState(v);
            setDirtySrc(v !== cssDraft);
          }}
        />
      ) : (
        <CodeEditor
          value={jsDraftState}
          language="javascript"
          onChange={(v) => {
            setJsDraftState(v);
            setDirtySrc(v !== jsDraft);
          }}
        />
      )}
    </div>
  );
}

function serializeTabHtml(page: import("../core/types").EditorPage): string {
  return serializeBodyContent(page.root);
}

// CodeMirror is imported lazily to keep the initial bundle small.
import { lazy, Suspense, useRef } from "react";
const CodeMirror = lazy(() => import("./CodeMirrorLazy"));

function CodeEditor({
  value,
  language,
  onChange,
}: {
  value: string;
  language: "html" | "css" | "javascript";
  onChange: (value: string) => void;
}) {
  return (
    <Suspense fallback={<div className="tw-code-loading">Loading editor…</div>}>
      <CodeMirror value={value} language={language} onChange={onChange} />
    </Suspense>
  );
}
