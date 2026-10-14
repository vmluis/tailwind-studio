/**
 * Inspector value read/write — resolves a UtilitySpec against a class list.
 *
 * Conflict handling (important for correctness):
 * - A token only belongs to a spec when its value is inside the spec's
 *   declared domain. This keeps e.g. `border-red-500` (color) alive when the
 *   border *width* changes, even though both share the `border-` prefix.
 * - Keyword families: only tokens produced by THIS spec are removed.
 * - Prefix families (padding, margin, gap, inset, border width, radius):
 *   setting "all sides" replaces the whole family; setting one side rewrites
 *   the "all sides" token into the remaining side tokens so the rendered
 *   result is deterministic regardless of Tailwind's generated CSS order.
 */

import { BREAKPOINT_NAMES, canonicalVariantOrder, formatClass, parseClass } from "./classes";
import type { ScaleId, UtilitySpec } from "./specs";

export interface PropertyRead {
  /** Encoded current value for the requested side (e.g. "4", "red-500", "flex"). */
  value: string | null;
  /** The exact token currently providing the value. */
  token: string | null;
  /** Set when the value comes from the "all sides" token. */
  inheritedFrom: string | null;
}

const SIZE_WORDS = ["full", "screen", "auto", "min", "max", "fit", "none"];

/** Is a utility suffix inside a scale's value domain? */
function suffixInDomain(scale: ScaleId | undefined, suffix: string, keywords: string[]): boolean {
  if (suffix.startsWith("[")) return true;
  if (keywords.includes(suffix)) return true;
  switch (scale) {
    case "spacing":
      return /^-?[\d.]+$/.test(suffix) || suffix === "px" || suffix === "auto";
    case "percent":
      return /^-?[\d.]+%?$/.test(suffix);
    case "fraction":
      return /^[\d./]+$/.test(suffix) || SIZE_WORDS.includes(suffix);
    case "number":
      return /^-?[\d.]+$/.test(suffix);
    case "px":
      return /^-?[\d.]+$/.test(suffix) || suffix === "px";
    case "length":
      return /^-?[\d.]+$/.test(suffix) || SIZE_WORDS.includes(suffix) || suffix === "px";
    case "fontSize":
      return /^-?[\d.]+$/.test(suffix) || /^-?[\d.]+(px|rem|em|%)$/.test(suffix);
    case "fontWeight":
      return /^\d+$/.test(suffix);
    case "leading":
      return /^-?[\d.]+$/.test(suffix);
    case "tracking":
      return /^-?[\d.]+$/.test(suffix) || /^-?[\d.]+(em|px|rem)$/.test(suffix);
    case "zIndex":
      return /^-?[\d]+$/.test(suffix);
    case "gridCols":
      return /^[\d]+$/.test(suffix) || ["none", "subgrid"].includes(suffix);
    case "color":
      // Colors are matched via matchBase in practice; be conservative.
      return /^[a-z][a-z0-9-]*$/.test(suffix) || suffix === "black" || suffix === "white";
    case "duration":
      return /^-?[\d]+$/.test(suffix);
    case "shadowSize":
      return /^-?[\d.]+$/.test(suffix);
    case "ringWidth":
      return /^-?[\d]+$/.test(suffix) || suffix === "inset";
    default:
      return false;
  }
}

/** Which side of a prefix family does this token use? */
function sideOfToken(spec: UtilitySpec, base: string): string | null {
  if (!spec.prefixMap) return null;
  const entries = Object.entries(spec.prefixMap).sort((a, b) => b[1].length - a[1].length);
  for (const [key, pfx] of entries) {
    if (base === pfx || base.startsWith(pfx + "-") || base.startsWith(pfx + "[")) return key;
  }
  return null;
}

/** True when the token is produced by this spec (same value domain). */
export function tokenBelongsToSpec(spec: UtilitySpec, base: string): boolean {
  // Rechazos explícitos: tokens que otra spec gestiona aunque compartan el
  // patrón (p. ej. `bg-[url(...)]` es background-image, no bg-size/position).
  if (spec.rejectBase && spec.rejectBase(base)) return false;
  if (spec.matchBase) return spec.matchBase(base) !== null;
  if (spec.prefixMap) {
    const side = sideOfToken(spec, base);
    if (side === null) return false;
    const pfx = spec.prefixMap[side]!;
    const suffix = base.slice(pfx.length).replace(/^-/, "");
    const keywordSuffixes = (spec.keywords ?? []).map((k) => k.suffix);
    if (suffix === "" && side !== "all") return false;
    return suffixInDomain(spec.scale, suffix, keywordSuffixes);
  }
  if (spec.keywords) {
    return spec.keywords.some((k) => base === k.suffix);
  }
  return false;
}

/** Encodes a spec value out of a base string. */
function valueFromBase(spec: UtilitySpec, base: string): string | null {
  if (spec.matchBase) return spec.matchBase(base);
  if (spec.prefixMap) {
    const side = sideOfToken(spec, base);
    if (side === null) return null;
    const pfx = spec.prefixMap[side]!;
    const suffix = base.slice(pfx.length).replace(/^-/, "");
    if (!tokenBelongsToSpec(spec, base)) return null;
    const kw = (spec.keywords ?? []).find((k) => k.suffix === suffix);
    if (kw) return kw.value;
    return suffix;
  }
  if (spec.keywords) {
    const kw = spec.keywords.find((k) => base === k.suffix);
    return kw ? kw.value : null;
  }
  return null;
}

/** Reads the current value of a spec for a side + variant set. */
export function readProperty(
  classes: string[],
  spec: UtilitySpec,
  variants: string[],
  side: string,
): PropertyRead {
  const variantKey = canonicalVariantOrder(variants).join(":");
  let sideHit: PropertyRead | null = null;
  let allHit: PropertyRead | null = null;

  for (const token of classes) {
    const parsed = parseClass(token);
    if (canonicalVariantOrder(parsed.variants).join(":") !== variantKey) continue;
    if (!tokenBelongsToSpec(spec, parsed.base)) continue;
    const value = valueFromBase(spec, parsed.base);
    if (value === null) continue;
    const hitSide = spec.prefixMap ? sideOfToken(spec, parsed.base) : "all";
    const read: PropertyRead = { value, token, inheritedFrom: null };
    if (spec.prefixMap && hitSide === side) sideHit = read;
    else if (spec.prefixMap && hitSide === "all") allHit = read;
    else if (!spec.prefixMap) sideHit = read;
  }
  if (sideHit) return sideHit;
  if (allHit) return { ...allHit, inheritedFrom: allHit.token };
  return { value: null, token: null, inheritedFrom: null };
}

export interface PropertyWrite {
  variants: string[];
  side: string;
  /** New encoded value, or null to clear the property. */
  value: string | null;
}

/** Builds the utility base for a spec side/value, or null when unsupported. */
export function buildUtilityBase(spec: UtilitySpec, side: string, value: string): string | null {
  if (spec.buildBase) {
    const built = spec.buildBase(value, side);
    if (built !== null) return built;
  }
  const prefix = spec.prefixMap?.[side];

  if (spec.keywords) {
    const kw = spec.keywords.find((k) => k.value === value);
    if (kw) {
      if (prefix === undefined) return kw.suffix;
      if (kw.suffix === "") return prefix;
      return `${prefix}-${kw.suffix}`;
    }
  }
  if (prefix === undefined) return null;

  // Fraction shorthand (1/2 → w-1/2).
  if (/^\d+\/\d+$/.test(value)) return `${prefix}-${value}`;
  // Arbitrary values: passthrough brackets or recognized units/colors.
  if (/^\[.*\]$/.test(value)) return `${prefix}-${value}`;
  if (/^-?[\d.]+$/.test(value)) {
    return `${prefix}-${value}`;
  }
  // Unidades con sufijo reconocido → valor arbitrario entre corchetes.
  if (/^-?[\d.]+(px|rem|em|%|vh|vw|ch|ex|fr|deg|turn)$/.test(value)) return `${prefix}-[${value}]`;
  if (/^#[0-9a-fA-F]{3,8}$/.test(value)) return `${prefix}-[${value}]`;
  if (/^(rgb|hsl|oklch|color-mix|var)\(/.test(value)) return `${prefix}-[${value}]`;
  // «px» como ancho de borde significa 1px: la utilidad es el prefijo solo
  // (`border`, `border-x`, `border-t`…); `border-px` no existe en Tailwind.
  if (value === "px" && prefix.startsWith("border")) return prefix;
  if (/^[a-zA-Z][a-zA-Z0-9-]*$/.test(value)) {
    // max-width/max-height no admiten `auto` en Tailwind (max-w-auto no es una
    // utilidad); el resto de palabras clave del desplegable sí son válidas.
    if (value === "auto" && (prefix === "max-w" || prefix === "max-h")) return null;
    if (spec.scale === "spacing" && spec.id === "padding" && value === "auto") {
      return null; // padding:auto does not exist in CSS
    }
    if (value === "auto" && spec.scale === "spacing" && !["x", "y", "all"].includes(side)) {
      return null; // CSS has no auto for single sides.
    }
    // gap no admite auto (CSS gap no tiene `auto`); padding se guarda arriba.
    if (value === "auto" && spec.scale === "spacing" && spec.id === "gap") return null;
    return `${prefix}-${value}`;
  }
  return null;
}

/** Applies a property write to a class list, preserving unrelated classes. */
export function writeProperty(
  classes: string[],
  spec: UtilitySpec,
  write: PropertyWrite,
): string[] {
  const variants = canonicalVariantOrder(write.variants);
  const prefix = spec.prefixMap?.[write.side];
  const isSided = typeof prefix === "string";
  const isAllSide = write.side === "all" && typeof spec.prefixMap?.["all"] === "string";

  let newBase: string | null = null;
  if (write.value !== null) {
    newBase = buildUtilityBase(spec, write.side, write.value);
    if (newBase === null) return classes; // Unsupported value: leave classes untouched.
  }

  // Un valor por propiedad entre breakpoints: al escribir en un breakpoint, el
  // valor de la MISMA propiedad en los demás breakpoints (con los mismos
  // estados) se reemplaza. Es el comportamiento documentado de los chips de
  // variante (regresión m7-features: cambiar de sm a md dejaba `sm:p-2`).
  const writeBreakpoints = variants.filter((v) => BREAKPOINT_NAMES.has(v));
  const writeStates = variants.filter((v) => !BREAKPOINT_NAMES.has(v));
  const otherBreakpoints = new Set(
    [...BREAKPOINT_NAMES].filter((b) => !writeBreakpoints.includes(b)),
  );

  // 2. A side-specific write on top of an "all sides" token expands the
  //    all-sides value into the remaining sides for deterministic output.
  const wantExpansion = isSided && !isAllSide && write.value !== null;
  const expandAllValue = wantExpansion
    ? readProperty(classes, spec, write.variants, "all").value
    : null;
  const canExpand =
    expandAllValue !== null &&
    Object.entries(spec.prefixMap ?? {}).some(([key]) => key !== "all" && key !== write.side);

  const variantKey = variants.join(":");
  let kept = classes.filter((token) => {
    const parsed = parseClass(token);
    // Tokens de la misma propiedad en OTROS breakpoints (mismos estados):
    // se reemplazan por el nuevo valor.
    if (writeBreakpoints.length > 0 && newBase !== null) {
      const tokenBreakpoints = parsed.variants.filter((v) => BREAKPOINT_NAMES.has(v));
      const tokenStates = parsed.variants.filter((v) => !BREAKPOINT_NAMES.has(v));
      const otherBreakpointOnly =
        tokenBreakpoints.length > 0 && tokenBreakpoints.every((b) => otherBreakpoints.has(b));
      const sameStates =
        tokenStates.length === writeStates.length &&
        writeStates.every((s) => tokenStates.includes(s));
      if (otherBreakpointOnly && sameStates && tokenBelongsToSpec(spec, parsed.base)) {
        return false;
      }
    }
    if (canonicalVariantOrder(parsed.variants).join(":") !== variantKey) return true;
    if (!tokenBelongsToSpec(spec, parsed.base)) return true;
    if (!spec.prefixMap) return false; // keyword family: replace
    if (isAllSide) return false; // "all sides" replaces the whole family
    if (isSided) {
      const side = sideOfToken(spec, parsed.base);
      if (side === write.side) return false; // the edited side is replaced
      if (side === "all" && canExpand) return false; // consumed by the expansion
      return true; // keep other sides
    }
    return true;
  });

  let extraTokens: string[] = [];
  if (canExpand && expandAllValue !== null) {
    for (const [key] of Object.entries(spec.prefixMap ?? {})) {
      if (key === "all" || key === write.side) continue;
      const rebuilt = buildUtilityBase(spec, key, expandAllValue);
      if (rebuilt) extraTokens.push(formatClass(variants, rebuilt));
    }
  }

  if (newBase === null) return kept;
  return [...kept, ...extraTokens, formatClass(variants, newBase)];
}
