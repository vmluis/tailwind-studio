/**
 * Utility specifications — the property table that drives the inspector.
 *
 * Each spec maps a CSS concept to concrete Tailwind utilities:
 * - `keywords` enumerate fixed values (display, justify, …)
 * - `prefixMap` supports sides (padding: all/x/y/t/r/b/l → p/px/py/pt/pr/pb/pl)
 * - custom `matchBase`/`buildBase` handle families sharing one prefix
 *   (text- is font-size, text-align AND text-color in Tailwind).
 */

import { parseArbitraryValue } from "./classes";

export type SectionId =
  | "layout"
  | "sizing"
  | "spacing"
  | "typography"
  | "background"
  | "border"
  | "effects"
  | "other";

export interface KeywordOption {
  value: string;
  label?: string;
  /** Utility suffix after the prefix, e.g. "flex" for display. */
  suffix: string;
}

export type ScaleId =
  | "spacing"
  | "percent"
  | "fraction"
  | "number"
  | "px"
  | "length"
  | "fontSize"
  | "fontWeight"
  | "leading"
  | "tracking"
  | "zIndex"
  | "gridCols"
  | "color"
  | "duration"
  | "shadowSize"
  | "ringWidth";

export interface UtilitySpec {
  id: string;
  label: string;
  section: SectionId;
  /** Keyword options rendered as a select/segmented control. */
  keywords?: KeywordOption[];
  /** Side key → Tailwind prefix (e.g. { all: "p", x: "px", t: "pt" }). */
  prefixMap?: Record<string, string>;
  /** Default side the inspector edits. */
  defaultSide?: string;
  /** Scale of the numeric value control. */
  scale?: ScaleId;
  supportsBreakpoints?: boolean;
  supportsStates?: boolean;
  docs?: string;
  /** Full custom parsing (used for text- family disambiguation). */
  matchBase?: (base: string) => string | null;
  /** Full custom building. */
  buildBase?: (value: string, side: string) => string | null;
  /** Extra prefixes that must be removed when this property is set. */
  extraConflicts?: string[];
  /** Tokens this base never belongs to, even if they match the prefix
   *  pattern (used when several specs share one prefix family). */
  rejectBase?: (base: string) => boolean;
}

// ---------------------------------------------------------------------------
// Shared option sets
// ---------------------------------------------------------------------------

const DISPLAY_KEYWORDS: KeywordOption[] = [
  { value: "block", suffix: "block" },
  { value: "inline-block", suffix: "inline-block" },
  { value: "inline", suffix: "inline" },
  { value: "flex", suffix: "flex" },
  { value: "inline-flex", suffix: "inline-flex" },
  { value: "grid", suffix: "grid" },
  { value: "inline-grid", suffix: "inline-grid" },
  { value: "table", suffix: "table" },
  { value: "contents", suffix: "contents" },
  { value: "hidden", suffix: "hidden" },
];

const POSITION_KEYWORDS: KeywordOption[] = [
  { value: "static", suffix: "static" },
  { value: "relative", suffix: "relative" },
  { value: "absolute", suffix: "absolute" },
  { value: "fixed", suffix: "fixed" },
  { value: "sticky", suffix: "sticky" },
];

const JUSTIFY_KEYWORDS: KeywordOption[] = [
  { value: "start", suffix: "start" },
  { value: "end", suffix: "end" },
  { value: "center", suffix: "center" },
  { value: "between", suffix: "between" },
  { value: "around", suffix: "around" },
  { value: "evenly", suffix: "evenly" },
  { value: "normal", suffix: "normal" },
  { value: "stretch", suffix: "stretch" },
];

const ITEMS_KEYWORDS: KeywordOption[] = [
  { value: "start", suffix: "start" },
  { value: "end", suffix: "end" },
  { value: "center", suffix: "center" },
  { value: "baseline", suffix: "baseline" },
  { value: "stretch", suffix: "stretch" },
];

const FONT_SIZE_KEYWORDS: KeywordOption[] = [
  "xs", "sm", "base", "lg", "xl", "2xl", "3xl", "4xl", "5xl",
  "6xl", "7xl", "8xl", "9xl",
].map((s) => ({ value: s, suffix: s }));

const FONT_WEIGHT_KEYWORDS: KeywordOption[] = [
  "thin", "extralight", "light", "normal", "medium", "semibold", "bold",
  "extrabold", "black",
].map((s) => ({ value: s, suffix: s }));

const LEADING_KEYWORDS: KeywordOption[] = [
  { value: "none", suffix: "none" },
  { value: "tight", suffix: "tight" },
  { value: "snug", suffix: "snug" },
  { value: "normal", suffix: "normal" },
  { value: "relaxed", suffix: "relaxed" },
  { value: "loose", suffix: "loose" },
];

const TRACKING_KEYWORDS: KeywordOption[] = [
  { value: "tighter", suffix: "tighter" },
  { value: "tight", suffix: "tight" },
  { value: "normal", suffix: "normal" },
  { value: "wide", suffix: "wide" },
  { value: "wider", suffix: "wider" },
  { value: "widest", suffix: "widest" },
];

const TEXT_ALIGN_KEYWORDS: KeywordOption[] = [
  { value: "left", suffix: "left" },
  { value: "center", suffix: "center" },
  { value: "right", suffix: "right" },
  { value: "justify", suffix: "justify" },
  { value: "start", suffix: "start" },
  { value: "end", suffix: "end" },
];

const TEXT_TRANSFORM_KEYWORDS: KeywordOption[] = [
  { value: "uppercase", suffix: "uppercase" },
  { value: "lowercase", suffix: "lowercase" },
  { value: "capitalize", suffix: "capitalize" },
  { value: "normal-case", suffix: "normal-case" },
];

const TEXT_WRAP_KEYWORDS: KeywordOption[] = [
  { value: "wrap", suffix: "wrap" },
  { value: "nowrap", suffix: "nowrap" },
  { value: "balance", suffix: "balance" },
  { value: "pretty", suffix: "pretty" },
];

const FONT_STYLE_KEYWORDS: KeywordOption[] = [
  { value: "italic", suffix: "italic" },
  { value: "not-italic", suffix: "not-italic" },
];

const BORDER_STYLE_KEYWORDS: KeywordOption[] = [
  { value: "solid", suffix: "solid" },
  { value: "dashed", suffix: "dashed" },
  { value: "dotted", suffix: "dotted" },
  { value: "double", suffix: "double" },
  { value: "none", suffix: "none" },
];

const OBJECT_FIT_KEYWORDS: KeywordOption[] = [
  { value: "contain", suffix: "contain" },
  { value: "cover", suffix: "cover" },
  { value: "fill", suffix: "fill" },
  { value: "none", suffix: "none" },
  { value: "scale-down", suffix: "scale-down" },
];

const OVERFLOW_KEYWORDS: KeywordOption[] = [
  { value: "visible", suffix: "visible" },
  { value: "hidden", suffix: "hidden" },
  { value: "clip", suffix: "clip" },
  { value: "scroll", suffix: "scroll" },
  { value: "auto", suffix: "auto" },
];

const CURSOR_KEYWORDS: KeywordOption[] = [
  { value: "auto", suffix: "auto" },
  { value: "default", suffix: "default" },
  { value: "pointer", suffix: "pointer" },
  { value: "wait", suffix: "wait" },
  { value: "text", suffix: "text" },
  { value: "move", suffix: "move" },
  { value: "help", suffix: "help" },
  { value: "not-allowed", suffix: "not-allowed" },
  { value: "grab", suffix: "grab" },
  { value: "grabbing", suffix: "grabbing" },
];

const VISIBILITY_KEYWORDS: KeywordOption[] = [
  { value: "visible", suffix: "visible" },
  { value: "invisible", suffix: "invisible" },
  { value: "collapse", suffix: "collapse" },
];

const WHITESPACE_KEYWORDS: KeywordOption[] = [
  { value: "normal", suffix: "normal" },
  { value: "nowrap", suffix: "nowrap" },
  { value: "pre", suffix: "pre" },
  { value: "pre-line", suffix: "pre-line" },
  { value: "pre-wrap", suffix: "pre-wrap" },
  { value: "break-spaces", suffix: "break-spaces" },
];

const LIST_STYLE_KEYWORDS: KeywordOption[] = [
  { value: "none", suffix: "none" },
  { value: "disc", suffix: "disc" },
  { value: "decimal", suffix: "decimal" },
];

const VERTICAL_ALIGN_KEYWORDS: KeywordOption[] = [
  { value: "baseline", suffix: "baseline" },
  { value: "top", suffix: "top" },
  { value: "middle", suffix: "middle" },
  { value: "bottom", suffix: "bottom" },
  { value: "text-top", suffix: "text-top" },
  { value: "text-bottom", suffix: "text-bottom" },
  { value: "sub", suffix: "sub" },
  { value: "super", suffix: "super" },
];

const TRANSITION_KEYWORDS: KeywordOption[] = [
  { value: "none", suffix: "none" },
  { value: "all", suffix: "all" },
  { value: "colors", suffix: "colors" },
  { value: "opacity", suffix: "opacity" },
  { value: "shadow", suffix: "shadow" },
  { value: "transform", suffix: "transform" },
];

// ---------------------------------------------------------------------------
// Sides helpers
// ---------------------------------------------------------------------------

const PADDING_SIDES: Record<string, string> = {
  all: "p", x: "px", y: "py", t: "pt", r: "pr", b: "pb", l: "pl",
};
const MARGIN_SIDES: Record<string, string> = {
  all: "m", x: "mx", y: "my", t: "mt", r: "mr", b: "mb", l: "ml",
};
const INSET_SIDES: Record<string, string> = {
  all: "inset", x: "inset-x", y: "inset-y",
  t: "top", r: "right", b: "bottom", l: "left",
};
const BORDER_WIDTH_SIDES: Record<string, string> = {
  all: "border", x: "border-x", y: "border-y",
  t: "border-t", r: "border-r", b: "border-b", l: "border-l",
};
const ROUNDED_SIDES: Record<string, string> = {
  all: "rounded", t: "rounded-t", r: "rounded-r", b: "rounded-b", l: "rounded-l",
  tl: "rounded-tl", tr: "rounded-tr", br: "rounded-br", bl: "rounded-bl",
};

/** Keywords shared by width/height controls. `none` NO es válido para
 *  width/height en Tailwind (`w-none`/`h-none` no existen) y `auto` tampoco
 *  lo es para max-* (`max-w-auto` no existe); cada spec declara lo suyo. */
const SIZE_KEYWORDS: KeywordOption[] = [
  { value: "full", suffix: "full" },
  { value: "screen", suffix: "screen" },
  { value: "min", suffix: "min" },
  { value: "max", suffix: "max" },
  { value: "fit", suffix: "fit" },
];

/** width/height añaden `auto`; max-width solo añade `none`. */
const WH_SIZE_KEYWORDS: KeywordOption[] = [{ value: "auto", suffix: "auto" }, ...SIZE_KEYWORDS];
const MAX_SIZE_KEYWORDS: KeywordOption[] = [...SIZE_KEYWORDS, { value: "none", suffix: "none" }];

const ASPECT_KEYWORDS: KeywordOption[] = [
  { value: "auto", suffix: "auto" },
  { value: "square", suffix: "square" },
  { value: "video", suffix: "video" },
];

// ---------------------------------------------------------------------------
// The spec table
// ---------------------------------------------------------------------------

// Sufijos de border-style: borderColor debe excluirlos para no tratar
// `border-solid` como un color (y borrarlo al aplicar color).
const BORDER_STYLE_SUFFIXES = new Set(["solid", "dashed", "dotted", "double", "none"]);

// Sufijos de background-size/position/repeat/attachment: bgColor debe
// excluirlos para no tratar `bg-cover`, `bg-center`, `bg-fixed`… como colores.
const BG_NON_COLOR_SUFFIXES = new Set([
  "auto", "cover", "contain", "center", "top", "bottom", "left", "right",
  "repeat", "no-repeat", "repeat-x", "repeat-y", "round", "space",
  "fixed", "local", "scroll",
]);

// Sufijos de text-wrap/whitespace: textColor debe excluirlos para no
// tratar `text-wrap`, `text-nowrap`, `text-balance` o `text-pretty` como
// colores (y borrarlos al aplicar un color de texto).
const TEXT_WRAP_SUFFIXES = new Set(["wrap", "nowrap", "balance", "pretty"]);

export const UTILITY_SPECS: UtilitySpec[] = [
  // ---------------------------- Layout ----------------------------
  {
    id: "display",
    label: "Display",
    section: "layout",
    keywords: DISPLAY_KEYWORDS,
    supportsBreakpoints: true,
  },
  {
    id: "position",
    label: "Position",
    section: "layout",
    keywords: POSITION_KEYWORDS,
    supportsBreakpoints: true,
  },
  {
    id: "zIndex",
    label: "Z-Index",
    section: "layout",
    scale: "zIndex",
    prefixMap: { all: "z" },
    defaultSide: "all",
  },
  {
    id: "overflow",
    label: "Overflow",
    section: "layout",
    keywords: OVERFLOW_KEYWORDS,
    prefixMap: { all: "overflow", x: "overflow-x", y: "overflow-y" },
    defaultSide: "all",
  },
  {
    id: "flexDirection",
    label: "Flex Direction",
    section: "layout",
    prefixMap: { all: "flex" },
    defaultSide: "all",
    keywords: [
      { value: "row", suffix: "row" },
      { value: "col", suffix: "col" },
      { value: "row-reverse", suffix: "row-reverse" },
      { value: "col-reverse", suffix: "col-reverse" },
    ],
  },
  {
    id: "flexWrap",
    label: "Flex Wrap",
    section: "layout",
    prefixMap: { all: "flex" },
    defaultSide: "all",
    keywords: [
      { value: "wrap", suffix: "wrap" },
      { value: "nowrap", suffix: "nowrap" },
      { value: "wrap-reverse", suffix: "wrap-reverse" },
    ],
  },
  {
    id: "justifyContent",
    label: "Justify Content",
    section: "layout",
    // El prefijo es obligatorio: `justify-start` y `items-start` son utilidades
    // distintas, y sin prefijo ambas specs emitían la misma clase suelta
    // (`start`), pisándose entre ellas al escribir.
    prefixMap: { all: "justify" },
    defaultSide: "all",
    keywords: JUSTIFY_KEYWORDS,
  },
  {
    id: "alignItems",
    label: "Align Items",
    section: "layout",
    prefixMap: { all: "items" },
    defaultSide: "all",
    keywords: ITEMS_KEYWORDS,
  },
  {
    id: "flexGrow",
    label: "Flex Grow",
    section: "layout",
    prefixMap: { all: "grow" },
    defaultSide: "all",
    keywords: [
      { value: "0", suffix: "0" },
      { value: "1", suffix: "1" },
    ],
    scale: "number",
  },
  {
    id: "flexShrink",
    label: "Flex Shrink",
    section: "layout",
    prefixMap: { all: "shrink" },
    defaultSide: "all",
    keywords: [
      { value: "0", suffix: "0" },
      { value: "1", suffix: "1" },
    ],
    scale: "number",
  },
  {
    id: "gridCols",
    label: "Grid Columns",
    section: "layout",
    scale: "gridCols",
    prefixMap: { all: "grid-cols" },
    defaultSide: "all",
    keywords: [
      { value: "1", suffix: "1" },
      { value: "2", suffix: "2" },
      { value: "3", suffix: "3" },
      { value: "4", suffix: "4" },
      { value: "5", suffix: "5" },
      { value: "6", suffix: "6" },
      { value: "7", suffix: "7" },
      { value: "8", suffix: "8" },
      { value: "9", suffix: "9" },
      { value: "10", suffix: "10" },
      { value: "11", suffix: "11" },
      { value: "12", suffix: "12" },
      { value: "none", suffix: "none" },
      { value: "subgrid", suffix: "subgrid" },
    ],
  },

  // ---------------------------- Sizing ----------------------------
  {
    id: "width",
    label: "Width",
    section: "sizing",
    keywords: WH_SIZE_KEYWORDS,
    scale: "fraction",
    prefixMap: { all: "w" },
    defaultSide: "all",
    supportsBreakpoints: true,
  },
  {
    id: "height",
    label: "Height",
    section: "sizing",
    keywords: WH_SIZE_KEYWORDS,
    scale: "fraction",
    prefixMap: { all: "h" },
    defaultSide: "all",
    supportsBreakpoints: true,
  },
  {
    id: "minWidth",
    label: "Min Width",
    section: "sizing",
    scale: "fraction",
    prefixMap: { all: "min-w" },
    defaultSide: "all",
  },
  {
    id: "maxWidth",
    label: "Max Width",
    section: "sizing",
    scale: "fraction",
    prefixMap: { all: "max-w" },
    defaultSide: "all",
    // max-width admite `none` (max-width: none) pero NO `auto`.
    keywords: MAX_SIZE_KEYWORDS,
  },
  {
    id: "minHeight",
    label: "Min Height",
    section: "sizing",
    scale: "fraction",
    prefixMap: { all: "min-h" },
    defaultSide: "all",
  },
  {
    id: "maxHeight",
    label: "Max Height",
    section: "sizing",
    scale: "fraction",
    prefixMap: { all: "max-h" },
    defaultSide: "all",
    // Igual que max-width: `none` válido, `auto` no.
    keywords: MAX_SIZE_KEYWORDS,
  },
  {
    id: "aspectRatio",
    label: "Aspect Ratio",
    section: "sizing",
    // Fracciones válidas como keywords (aspect-16/9…); sin escala numérica
    // porque aspect-full/screen/min/max/fit NO existen. Un número suelto se
    // envuelve en corchetes (`aspect-[4]`) mediante buildBase.
    keywords: [
      ...ASPECT_KEYWORDS,
      { value: "16/9", suffix: "16/9", label: "16:9" },
      { value: "4/3", suffix: "4/3", label: "4:3" },
      { value: "3/2", suffix: "3/2", label: "3:2" },
    ],
    prefixMap: { all: "aspect" },
    defaultSide: "all",
    buildBase: (value) => {
      if (/^\d+\/\d+$/.test(value)) return `aspect-${value}`;
      if (/^-?[\d.]+$/.test(value)) return `aspect-[${value}]`;
      return null; // keywords/otros: rutas genéricas
    },
  },

  // ---------------------------- Spacing ----------------------------
  {
    id: "padding",
    label: "Padding",
    section: "spacing",
    scale: "spacing",
    prefixMap: PADDING_SIDES,
    defaultSide: "all",
  },
  {
    id: "margin",
    label: "Margin",
    section: "spacing",
    scale: "spacing",
    prefixMap: MARGIN_SIDES,
    defaultSide: "all",
  },
  {
    id: "gap",
    label: "Gap",
    section: "spacing",
    scale: "spacing",
    prefixMap: { all: "gap", x: "gap-x", y: "gap-y" },
    defaultSide: "all",
  },
  {
    id: "inset",
    label: "Inset",
    section: "spacing",
    scale: "spacing",
    prefixMap: INSET_SIDES,
    defaultSide: "all",
  },

  // ---------------------------- Typography ----------------------------
  {
    id: "fontFamily",
    label: "Font Family",
    section: "typography",
    prefixMap: { all: "font" },
    defaultSide: "all",
    keywords: [
      { value: "sans", suffix: "sans", label: "Sans (ui-sans-serif, system-ui)" },
      { value: "serif", suffix: "serif", label: "Serif" },
      { value: "mono", suffix: "mono", label: "Mono" },
    ],
    docs: "Project fonts from Design > Fonts are listed here automatically.",
  },
  {
    id: "fontSize",
    label: "Font Size",
    section: "typography",
    keywords: FONT_SIZE_KEYWORDS,
    scale: "fontSize",
    matchBase: (base) => {
      const kw = FONT_SIZE_KEYWORDS.find((k) => base === `text-${k.suffix}`);
      if (kw) return kw.value;
      const rest = base.startsWith("text-") ? base.slice(5) : "";
      const arb = parseArbitraryValue(rest);
      if (arb !== null && /^-?[\d.]+(px|rem|em|%)$/.test(arb)) return arb;
      return null;
    },
    buildBase: (value) => {
      if (FONT_SIZE_KEYWORDS.some((k) => k.value === value)) return `text-${value}`;
      if (/^-?[\d.]+(px|rem|em|%)$/.test(value)) return `text-[${value}]`;
      return null;
    },
  },
  {
    id: "fontWeight",
    label: "Font Weight",
    section: "typography",
    keywords: FONT_WEIGHT_KEYWORDS,
    matchBase: (base) => {
      const kw = FONT_WEIGHT_KEYWORDS.find((k) => base === `font-${k.suffix}`);
      if (kw) return kw.value;
      const arb = parseArbitraryValue(base.startsWith("font-") ? base.slice(5) : "");
      if (arb !== null) return arb;
      return null;
    },
    buildBase: (value) => {
      if (FONT_WEIGHT_KEYWORDS.some((k) => k.value === value)) return `font-${value}`;
      if (/^\d+$/.test(value)) return `font-[${value}]`;
      return null;
    },
  },
  {
    id: "fontStyle",
    label: "Font Style",
    section: "typography",
    keywords: FONT_STYLE_KEYWORDS,
  },
  {
    id: "textAlign",
    label: "Text Align",
    section: "typography",
    keywords: TEXT_ALIGN_KEYWORDS,
    matchBase: (base) => {
      const kw = TEXT_ALIGN_KEYWORDS.find((k) => base === `text-${k.suffix}`);
      return kw ? kw.value : null;
    },
    buildBase: (value) =>
      TEXT_ALIGN_KEYWORDS.some((k) => k.value === value) ? `text-${value}` : null,
  },
  {
    id: "textColor",
    label: "Text Color",
    section: "typography",
    scale: "color",
    matchBase: (base) => {
      if (!base.startsWith("text-")) return null;
      const suffix = base.slice(5);
      if (TEXT_ALIGN_KEYWORDS.some((k) => k.suffix === suffix)) return null;
      if (FONT_SIZE_KEYWORDS.some((k) => k.suffix === suffix)) return null;
      if (TEXT_WRAP_SUFFIXES.has(suffix)) return null;
      if (suffix.startsWith("[")) return parseArbitraryValue(suffix);
      return suffix;
    },
    buildBase: (value) =>
      value.startsWith("#") || /^(rgb|hsl|oklch|var|color-mix)\(/.test(value) ? `text-[${value}]` : `text-${value}`,
  },
  {
    id: "lineHeight",
    label: "Line Height",
    section: "typography",
    keywords: LEADING_KEYWORDS,
    matchBase: (base) => {
      const kw = LEADING_KEYWORDS.find((k) => base === `leading-${k.suffix}`);
      if (kw) return kw.value;
      const rest = base.startsWith("leading-") ? base.slice(8) : "";
      if (parseArbitraryValue(rest) !== null) return parseArbitraryValue(rest);
      if (/^\d+(\.\d+)?$/.test(rest)) return rest;
      return null;
    },
    buildBase: (value) => {
      if (LEADING_KEYWORDS.some((k) => k.value === value)) return `leading-${value}`;
      if (/^\d+(\.\d+)?$/.test(value)) return `leading-${value}`;
      if (/^\[.*\]$/.test(value)) return `leading-${value}`;
      return `leading-[${value}]`;
    },
  },
  {
    id: "letterSpacing",
    label: "Letter Spacing",
    section: "typography",
    keywords: TRACKING_KEYWORDS,
    matchBase: (base) => {
      const kw = TRACKING_KEYWORDS.find((k) => base === `tracking-${k.suffix}`);
      if (kw) return kw.value;
      const rest = base.startsWith("tracking-") ? base.slice(9) : "";
      const arb = parseArbitraryValue(rest);
      if (arb !== null) return arb;
      if (/^-?[\d.]+(em|px|rem)$/.test(rest)) return rest;
      return null;
    },
    buildBase: (value) => {
      if (TRACKING_KEYWORDS.some((k) => k.value === value)) return `tracking-${value}`;
      return `tracking-[${value}]`;
    },
  },
  {
    id: "textTransform",
    label: "Text Transform",
    section: "typography",
    keywords: TEXT_TRANSFORM_KEYWORDS,
  },
  {
    id: "textDecoration",
    label: "Text Decoration",
    section: "typography",
    // Familia sin lados: cada keyword lleva la clase completa como sufijo
    // (`underline`, `no-underline`, …). Con un prefixMap por lado el builder
    // concatenaba prefijo + sufijo y producía la clase inválida
    // `underline-underline`; además el token correcto `underline` no se leía.
    keywords: [
      { value: "none", suffix: "no-underline" },
      { value: "underline", suffix: "underline" },
      { value: "overline", suffix: "overline" },
      { value: "line-through", suffix: "line-through" },
    ],
  },
  {
    id: "textWrap",
    label: "Text Wrap",
    section: "typography",
    // Utilidades text-wrap/text-nowrap/text-balance/text-pretty: sin prefijo
    // se emitía `wrap`/`nowrap` sueltos, que no son clases de Tailwind.
    prefixMap: { all: "text" },
    defaultSide: "all",
    keywords: TEXT_WRAP_KEYWORDS,
  },
  {
    id: "whitespace",
    label: "Whitespace",
    section: "typography",
    prefixMap: { all: "whitespace" },
    defaultSide: "all",
    keywords: WHITESPACE_KEYWORDS,
  },
  {
    id: "listStyle",
    label: "List Style",
    section: "typography",
    prefixMap: { all: "list" },
    defaultSide: "all",
    keywords: LIST_STYLE_KEYWORDS,
  },
  {
    id: "verticalAlign",
    label: "Vertical Align",
    section: "typography",
    prefixMap: { all: "align" },
    defaultSide: "all",
    keywords: VERTICAL_ALIGN_KEYWORDS,
  },

  // ---------------------------- Background ----------------------------
  {
    id: "bgColor",
    label: "Background Color",
    section: "background",
    scale: "color",
    matchBase: (base) => {
      if (!base.startsWith("bg-")) return null;
      if (base === "bg-none") return "none";
      // Degradados: los gestiona la spec bgGradient, no son colores.
      if (base.startsWith("bg-gradient-to-") || base.startsWith("bg-linear-") || base.startsWith("bg-radial") || base.startsWith("bg-conic")) return null;
      const suffix = base.slice(3);
      // Excluir utilidades de tamaño/posición/repetición/adhesión: si se
      // trataran como colores, aplicar un color de fondo las borraría
      // (`bg-cover`, `bg-center`, `bg-no-repeat`, `bg-fixed`…).
      if (BG_NON_COLOR_SUFFIXES.has(suffix)) return null;
      if (suffix.startsWith("[")) return parseArbitraryValue(suffix);
      return suffix;
    },
    buildBase: (value) =>
      value.startsWith("#") || /^(rgb|hsl|oklch|var|color-mix)\(/.test(value) ? `bg-[${value}]` : `bg-${value}`,
  },
  {
    id: "bgImage",
    label: "Background Image",
    section: "background",
    // Familia de un solo valor gestionada con matchBase/buildBase: escribe
    // bg-[url(<asset>)] usando los assets del proyecto (el inspector muestra
    // un selector; el canvas los incrusta como data URL y la exportación los
    // copia). El valor `null` elimina la imagen de fondo.
    matchBase: (base) => {
      // Plana (bg-[url(…)]) o en la capa de efectos (before:bg-[url(…)]).
      const layer = base.startsWith("before:bg-[");
      if (!layer && !base.startsWith("bg-[")) return null;
      const inner = parseArbitraryValue(base.slice(layer ? "before:bg-".length : 3));
      if (inner === null) return null;
      const m = inner.match(/^url\((.*)\)$/);
      if (!m) return null;
      return (m[1] ?? "").replace(/^['"]|['"]$/g, "");
    },
    buildBase: (value) => {
      if (/^\[.*\]$/.test(value)) return value; // ya arbitrario
      if (/^url\(.*\)$/.test(value)) return `bg-[${value}]`;
      // Nombres de asset sanean en la importación (sin espacios ni paréntesis);
      // las URLs externas se aceptan tal cual.
      if (/^[\w.\-]+$/.test(value) || /^(https?:|\/|data:)/.test(value)) {
        return `bg-[url(${value})]`;
      }
      return null;
    },
    docs: "Uses a project asset as background image. Pick one below; clear to remove.",
  },
  {
    id: "bgFx",
    label: "Background Effects",
    section: "background",
    // Sin keywords/scale: el control es específico (selector de efectos) y la
    // escritura la hace una acción dedicada del store sobre una capa
    // ::before, para que blur/sombra no toquen el contenido del elemento.
    docs: "Blur/shadow applied only to the background image (a ::before layer). Requires a background image.",
  },
  {
    id: "bgGradient",
    label: "Gradient",
    section: "background",
    // Tailwind v4 renombró bg-gradient-* a bg-linear-*: el prefijo forma la
    // clase completa (`bg-linear-to-t`), si no se emitiría `to-t` suelto.
    prefixMap: { all: "bg-linear" },
    defaultSide: "all",
    keywords: [
      { value: "to-t", suffix: "to-t" },
      { value: "to-tr", suffix: "to-tr" },
      { value: "to-r", suffix: "to-r" },
      { value: "to-br", suffix: "to-br" },
      { value: "to-b", suffix: "to-b" },
      { value: "to-bl", suffix: "to-bl" },
      { value: "to-l", suffix: "to-l" },
      { value: "to-tl", suffix: "to-tl" },
    ],
    docs: "Combines with gradient color stops: from-*, via-* and to-* classes. Add them in the CSS/code view.",
  },
  {
    id: "bgSize",
    label: "Background Size",
    section: "background",
    prefixMap: { all: "bg" },
    defaultSide: "all",
    // bg-[url(...)] es background-image (spec bgImage), no tamaño: sin este
    // rechazo, cambiar el tamaño borraba la imagen de fondo.
    rejectBase: (base) => base.startsWith("bg-[url("),
    keywords: [
      { value: "auto", suffix: "auto" },
      { value: "cover", suffix: "cover" },
      { value: "contain", suffix: "contain" },
    ],
  },
  {
    id: "bgPosition",
    label: "Background Position",
    section: "background",
    prefixMap: { all: "bg" },
    defaultSide: "all",
    rejectBase: (base) => base.startsWith("bg-[url("),
    keywords: [
      { value: "center", suffix: "center" },
      { value: "top", suffix: "top" },
      { value: "bottom", suffix: "bottom" },
      { value: "left", suffix: "left" },
      { value: "right", suffix: "right" },
    ],
  },
  {
    id: "bgRepeat",
    label: "Background Repeat",
    section: "background",
    prefixMap: { all: "bg" },
    defaultSide: "all",
    rejectBase: (base) => base.startsWith("bg-[url("),
    keywords: [
      { value: "repeat", suffix: "repeat" },
      { value: "no-repeat", suffix: "no-repeat" },
      { value: "repeat-x", suffix: "repeat-x" },
      { value: "repeat-y", suffix: "repeat-y" },
      // Tailwind las llama bg-repeat-round / bg-repeat-space (no bg-round).
      { value: "round", suffix: "repeat-round" },
      { value: "space", suffix: "repeat-space" },
    ],
  },

  // ---------------------------- Border ----------------------------
  {
    id: "borderWidth",
    label: "Border Width",
    section: "border",
    scale: "px",
    prefixMap: BORDER_WIDTH_SIDES,
    defaultSide: "all",
    keywords: [
      { value: "0", suffix: "0" },
      { value: "1", suffix: "", label: "1px" },
      { value: "2", suffix: "2" },
      { value: "4", suffix: "4" },
      { value: "8", suffix: "8" },
    ],
    extraConflicts: ["border"],
  },
  {
    id: "borderColor",
    label: "Border Color",
    section: "border",
    scale: "color",
    prefixMap: BORDER_WIDTH_SIDES,
    defaultSide: "all",
    // El prefijo border- lo comparten ancho, estilo y color. Al leer hay que
    // probar primero los prefijos largos (border-x-red-500 no es el color
    // "x-red-500") y descartar sufijos que son anchos (border-2) o estilos
    // (border-solid): si no, al aplicar un color se borrarían esas clases.
    matchBase: (base) => {
      const sides = Object.values(BORDER_WIDTH_SIDES).sort((a, b) => b.length - a.length);
      for (const s of sides) {
        if (base.startsWith(`${s}-`)) {
          const suffix = base.slice(s.length + 1);
          if (suffix === "") return null;
          if (/^\d+(\.\d+)?$/.test(suffix)) return null; // ancho: border-2, border-x-4
          if (BORDER_STYLE_SUFFIXES.has(suffix)) return null; // border-solid…
          return suffix.startsWith("[") ? parseArbitraryValue(suffix) : suffix;
        }
      }
      return null;
    },
    buildBase: (value, side) => `border${side === "all" ? "" : `-${side}`}-${value}`,
  },
  {
    id: "borderStyle",
    label: "Border Style",
    section: "border",
    prefixMap: { all: "border" },
    defaultSide: "all",
    keywords: BORDER_STYLE_KEYWORDS,
  },
  {
    id: "borderRadius",
    label: "Border Radius",
    section: "border",
    scale: "length",
    prefixMap: ROUNDED_SIDES,
    defaultSide: "all",
    keywords: [
      { value: "none", suffix: "none" },
      { value: "full", suffix: "full" },
      { value: "sm", suffix: "sm" },
      { value: "md", suffix: "md" },
      { value: "lg", suffix: "lg" },
      { value: "xl", suffix: "xl" },
      { value: "2xl", suffix: "2xl" },
      { value: "3xl", suffix: "3xl" },
    ],
  },

  // ---------------------------- Effects ----------------------------
  {
    id: "boxShadow",
    label: "Box Shadow",
    section: "effects",
    keywords: [
      { value: "none", suffix: "none" },
      { value: "sm", suffix: "sm" },
      { value: "md", suffix: "md" },
      { value: "lg", suffix: "lg" },
      { value: "xl", suffix: "xl" },
      { value: "2xl", suffix: "2xl" },
      { value: "inner", suffix: "inner" },
    ],
    matchBase: (base) => {
      const rest = base.startsWith("shadow-") ? base.slice(7) : "";
      if (base === "shadow") return "DEFAULT";
      if (rest.startsWith("[")) return parseArbitraryValue(rest);
      if (/^(none|sm|md|lg|xl|2xl|inner)$/.test(rest)) return rest;
      return null;
    },
    buildBase: (value) => (value === "DEFAULT" ? "shadow" : `shadow-${value}`),
  },
  {
    id: "ringWidth",
    label: "Ring Width",
    section: "effects",
    scale: "ringWidth",
    prefixMap: { all: "ring" },
    defaultSide: "all",
    keywords: [
      { value: "0", suffix: "0" },
      { value: "1", suffix: "1" },
      { value: "2", suffix: "2" },
      { value: "4", suffix: "4" },
      { value: "8", suffix: "8" },
      { value: "inset", suffix: "inset" },
    ],
  },
  {
    id: "opacity",
    label: "Opacity",
    section: "effects",
    scale: "number",
    prefixMap: { all: "opacity" },
    defaultSide: "all",
  },
  {
    id: "transition",
    label: "Transition",
    section: "effects",
    prefixMap: { all: "transition" },
    defaultSide: "all",
    keywords: TRANSITION_KEYWORDS,
  },
  {
    id: "transitionDuration",
    label: "Duration",
    section: "effects",
    scale: "duration",
    prefixMap: { all: "duration" },
    defaultSide: "all",
  },
  {
    id: "transitionTiming",
    label: "Easing",
    section: "effects",
    prefixMap: { all: "ease" },
    defaultSide: "all",
    keywords: [
      { value: "linear", suffix: "linear" },
      { value: "in", suffix: "in" },
      { value: "out", suffix: "out" },
      { value: "in-out", suffix: "in-out" },
    ],
  },
  {
    id: "scale",
    label: "Scale",
    section: "effects",
    scale: "number",
    prefixMap: { all: "scale" },
    defaultSide: "all",
  },
  {
    id: "rotate",
    label: "Rotate",
    section: "effects",
    scale: "length",
    prefixMap: { all: "rotate" },
    defaultSide: "all",
  },
  {
    id: "translateX",
    label: "Translate X",
    section: "effects",
    scale: "length",
    prefixMap: { all: "translate-x" },
    defaultSide: "all",
  },
  {
    id: "translateY",
    label: "Translate Y",
    section: "effects",
    scale: "length",
    prefixMap: { all: "translate-y" },
    defaultSide: "all",
  },
  {
    id: "blur",
    label: "Blur",
    section: "effects",
    prefixMap: { all: "blur" },
    defaultSide: "all",
    keywords: [
      { value: "none", suffix: "none" },
      { value: "sm", suffix: "sm" },
      { value: "md", suffix: "md" },
      { value: "lg", suffix: "lg" },
      { value: "xl", suffix: "xl" },
      { value: "2xl", suffix: "2xl" },
      { value: "3xl", suffix: "3xl" },
    ],
  },

  // ---------------------------- Other ----------------------------
  {
    id: "cursor",
    label: "Cursor",
    section: "other",
    prefixMap: { all: "cursor" },
    defaultSide: "all",
    keywords: CURSOR_KEYWORDS,
  },
  {
    id: "visibility",
    label: "Visibility",
    section: "other",
    keywords: VISIBILITY_KEYWORDS,
  },
  {
    id: "objectFit",
    label: "Object Fit",
    section: "other",
    prefixMap: { all: "object" },
    defaultSide: "all",
    keywords: OBJECT_FIT_KEYWORDS,
  },
  {
    id: "objectPosition",
    label: "Object Position",
    section: "other",
    prefixMap: { all: "object" },
    defaultSide: "all",
    keywords: [
      { value: "center", suffix: "center" },
      { value: "top", suffix: "top" },
      { value: "bottom", suffix: "bottom" },
      { value: "left", suffix: "left" },
      { value: "right", suffix: "right" },
    ],
  },
];

export const SPECS_BY_ID: Record<string, UtilitySpec> = Object.fromEntries(
  UTILITY_SPECS.map((s) => [s.id, s]),
);

export const SECTION_LABELS: Record<SectionId, string> = {
  layout: "Layout",
  sizing: "Sizing",
  spacing: "Spacing",
  typography: "Typography",
  background: "Background",
  border: "Border",
  effects: "Effects",
  other: "Other",
};

/** Tailwind default spacing scale (times 0.25rem). */
export const SPACING_SCALE = [
  "0", "0.5", "1", "1.5", "2", "2.5", "3", "3.5", "4", "5", "6", "7", "8",
  "9", "10", "11", "12", "14", "16", "20", "24", "28", "32", "36", "40",
  "44", "48", "52", "56", "60", "64", "72", "80", "96",
];
