/**
 * Tailwind class token model.
 *
 * Parses class tokens into (variants, base utility), applies inspector edits
 * with conservative conflict resolution, and preserves unknown/valid classes.
 *
 * This module deliberately does NOT use tailwind-merge: conflict resolution is
 * limited to well-understood utility families where replacing a class with a
 * conflicting one cannot change meaning for unrelated properties. Unknown
 * classes are always preserved.
 */

export interface ParsedClass {
  /** Full original token, e.g. "md:hover:bg-red-500". */
  raw: string;
  /** Variant prefixes in order, e.g. ["md", "hover"]. */
  variants: string[];
  /** Utility without variants, e.g. "bg-red-500". */
  base: string;
  /** True for arbitrary values, e.g. "w-[13px]". */
  arbitrary: boolean;
}

/** Canonical variant order: breakpoints first (ascending), then states. */
const STATE_VARIANTS = new Set([
  "hover", "focus", "focus-visible", "active", "disabled", "visited",
  "target", "checked", "first", "last", "odd", "even", "dark", "motion-safe",
  "motion-reduce", "required", "valid", "invalid", "read-only", "placeholder-shown",
  "autofill", "open",
]);

export const BREAKPOINT_NAMES = new Set(["sm", "md", "lg", "xl", "2xl", "3xl"]);

const KNOWN_VARIANTS = new Set([...STATE_VARIANTS, ...BREAKPOINT_NAMES]);

/** Splits a class attribute value into tokens. */
export function splitClassAttribute(value: string): string[] {
  return value.split(/\s+/).filter((t) => t.length > 0);
}

/** Joins tokens into a class attribute value (deduped, order preserved). */
export function joinClassAttribute(tokens: string[]): string {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const t of tokens) {
    if (!seen.has(t)) out.push(t);
    seen.add(t);
  }
  return out.join(" ");
}

/**
 * Splits "md:hover:bg-red-500" into variants + base. Bracket segments can
 * contain colons, so we scan char by char honoring [] depth.
 */
export function parseClass(token: string): ParsedClass {
  const variants: string[] = [];
  let depth = 0;
  let baseStart = 0;
  let searchStart = 0;
  for (let i = 0; i < token.length; i++) {
    const ch = token[i];
    if (ch === "[") depth += 1;
    else if (ch === "]") depth = Math.max(0, depth - 1);
    else if (ch === ":" && depth === 0) {
      const candidate = token.slice(searchStart, i);
      if (isKnownVariantCandidate(candidate)) {
        variants.push(candidate);
        searchStart = i + 1;
        baseStart = i + 1;
      }
    }
  }
  const base = token.slice(baseStart);
  return {
    raw: token,
    variants,
    base,
    arbitrary: base.includes("["),
  };
}

/**
 * Decides whether a colon-prefixed segment is a variant. Unknown prefixes are
 * NOT treated as variants (they stay in the utility, e.g. custom group names),
 * so arbitrary user classes survive round-trips.
 */
function isKnownVariantCandidate(segment: string): boolean {
  if (segment.length === 0) return false;
  // Group/peer markers (e.g. group-hover:, peer-focus:) contain a dash too.
  if (segment.startsWith("group-") || segment.startsWith("peer-")) return true;
  if (segment.startsWith("has-") || segment.startsWith("not-") || segment.startsWith("aria-")) return true;
  if (segment.startsWith("data-") || segment.startsWith("supports-")) return true;
  if (segment.startsWith("min-") || segment.startsWith("max-")) return true;
  return KNOWN_VARIANTS.has(segment);
}

/** Formats a full token from variants + base. */
export function formatClass(variants: string[], base: string): string {
  return [...variants, base].join(":");
}

/** Orders variants canonically: breakpoints (sm→2xl), then states. */
export function canonicalVariantOrder(variants: string[]): string[] {
  const breakpoints = variants.filter((v) => BREAKPOINT_NAMES.has(v));
  const states = variants.filter((v) => !BREAKPOINT_NAMES.has(v));
  breakpoints.sort((a, b) => {
    const order = ["sm", "md", "lg", "xl", "2xl", "3xl"];
    return order.indexOf(a) - order.indexOf(b);
  });
  return [...breakpoints, ...states];
}

/** Removes a utility token (identified by exact variants + base prefix match). */
export function removeTokens(
  classes: string[],
  predicate: (parsed: ParsedClass) => boolean,
): string[] {
  return classes.filter((token) => {
    const parsed = parseClass(token);
    return !predicate(parsed);
  });
}

/** True when parsed token's base starts with one of `prefixes`. */
export function baseMatchesPrefix(parsed: ParsedClass, prefixes: string[]): boolean {
  return prefixes.some((p) => {
    if (p.length === 0) return true;
    if (parsed.base === p) return true;
    if (!parsed.base.startsWith(p)) return false;
    // Ensure a real prefix boundary: "p-4" matches prefix "p", but "pt-4"
    // must not match prefix "px". Use '-', '[' or end-of-token as boundary.
    const next = parsed.base[p.length];
    return next === "-" || next === "[" || next === undefined;
  });
}

/** Sets (or clears) one utility token inside a class list, resolving conflicts. */
export function setUtility(
  classes: string[],
  opts: {
    /** Variant prefixes in canonical order, e.g. ["md", "hover"]. */
    variants: string[];
    /** The new utility base, e.g. "px-4". Null removes the property's tokens. */
    base: string | null;
    /** Prefixes considered conflicting for this property, e.g. ["px"]. */
    conflictPrefixes: string[];
    /** Prefixes that are overridden by this new value, e.g. ["p"] when setting px. */
    overriddenPrefixes?: string[];
    /** Parsed class is required to have exactly these variants. */
    exactVariants?: boolean;
  },
): string[] {
  const variantKey = canonicalVariantOrder(opts.variants).join(":");
  const conflicts = new Set([...opts.conflictPrefixes, ...(opts.overriddenPrefixes ?? [])]);

  const kept = classes.filter((token) => {
    const parsed = parseClass(token);
    if (canonicalVariantOrder(parsed.variants).join(":") !== variantKey) return true;
    if (!baseMatchesPrefix(parsed, [...conflicts])) return true;
    return false;
  });

  if (opts.base === null) return kept;

  const newToken = formatClass(canonicalVariantOrder(opts.variants), opts.base);
  return [...kept, newToken];
}

/** Finds the current utility value for a property given its prefixes. */
export function getUtilityValue(
  classes: string[],
  variants: string[],
  prefixes: string[],
): { token: string | null; value: string | null } {
  const variantKey = canonicalVariantOrder(variants).join(":");
  let best: { token: string; value: string; prefixLen: number } | null = null;
  for (const token of classes) {
    const parsed = parseClass(token);
    if (canonicalVariantOrder(parsed.variants).join(":") !== variantKey) continue;
    const prefixLen = matchedPrefixLength(parsed.base, prefixes);
    if (prefixLen < 0) continue;
    if (!best || prefixLen > best.prefixLen) {
      const value = parsed.base.slice(prefixLen);
      best = { token, value, prefixLen };
    }
  }
  if (!best) return { token: null, value: null };
  return { token: best.token, value: best.value };
}

/** Public: length of the longest matching prefix (+1), or -1 when none. */
export function matchedPrefixLengthOf(base: string, prefixes: string[]): number {
  return matchedPrefixLength(base, prefixes);
}

function matchedPrefixLength(base: string, prefixes: string[]): number {
  let longest = -1;
  for (const p of prefixes) {
    if (p.length === 0) continue;
    if (base === p) {
      longest = Math.max(longest, p.length + 1);
    } else if (base.startsWith(p)) {
      const next = base[p.length];
      if (next === "-" || next === "[") longest = Math.max(longest, p.length + 1);
    }
  }
  return longest;
}

/** Parses an arbitrary value out of a utility suffix: "[13px]" → "13px". */
export function parseArbitraryValue(suffix: string): string | null {
  const m = suffix.match(/^\[(.*)\]$/s);
  if (!m) return null;
  return m[1] ?? null;
}

/** True if the suffix is a numeric-ish scale value (e.g. "4", "0.5"). */
export function isScaleValue(suffix: string): boolean {
  return /^-?\d+(\.\d+)?$/.test(suffix);
}
