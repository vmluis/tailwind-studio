/**
 * Animation system — presets, encoding, and keyframe management.
 *
 * Presets compile to a Tailwind arbitrary `animate-[...]` utility plus a
 * managed @keyframes block in the project's global CSS. The encoded value
 * round-trips so the Animation tab can read back the current settings.
 */

export interface AnimationPreset {
  id: string;
  name: string;
  /** CSS keyframes body (without @keyframes wrapper). */
  keyframes: string;
  defaults: {
    duration: number;
    easing: string;
    delay: number;
    iterations: string;
    direction: string;
  };
}

export const ANIMATION_PRESETS: AnimationPreset[] = [
  {
    id: "fade-in",
    name: "Fade In",
    keyframes: "from { opacity: 0; } to { opacity: 1; }",
    defaults: { duration: 0.6, easing: "ease-out", delay: 0, iterations: "1", direction: "normal" },
  },
  {
    id: "fade-out",
    name: "Fade Out",
    keyframes: "from { opacity: 1; } to { opacity: 0; }",
    defaults: { duration: 0.6, easing: "ease-in", delay: 0, iterations: "1", direction: "normal" },
  },
  {
    id: "slide-up",
    name: "Slide Up",
    keyframes: "from { transform: translateY(24px); opacity: 0; } to { transform: translateY(0); opacity: 1; }",
    defaults: { duration: 0.5, easing: "ease-out", delay: 0, iterations: "1", direction: "normal" },
  },
  {
    id: "slide-down",
    name: "Slide Down",
    keyframes: "from { transform: translateY(-24px); opacity: 0; } to { transform: translateY(0); opacity: 1; }",
    defaults: { duration: 0.5, easing: "ease-out", delay: 0, iterations: "1", direction: "normal" },
  },
  {
    id: "slide-left",
    name: "Slide Left",
    keyframes: "from { transform: translateX(24px); opacity: 0; } to { transform: translateX(0); opacity: 1; }",
    defaults: { duration: 0.5, easing: "ease-out", delay: 0, iterations: "1", direction: "normal" },
  },
  {
    id: "zoom-in",
    name: "Zoom In",
    keyframes: "from { transform: scale(0.85); opacity: 0; } to { transform: scale(1); opacity: 1; }",
    defaults: { duration: 0.45, easing: "ease-out", delay: 0, iterations: "1", direction: "normal" },
  },
  {
    id: "bounce",
    name: "Bounce",
    keyframes: "0%, 20%, 53%, 100% { transform: translateY(0); } 40%, 43% { transform: translateY(-18px); } 70% { transform: translateY(-9px); } 90% { transform: translateY(-4px); }",
    defaults: { duration: 1, easing: "ease-in-out", delay: 0, iterations: "1", direction: "normal" },
  },
  {
    id: "pulse-soft",
    name: "Pulse",
    keyframes: "0%, 100% { transform: scale(1); } 50% { transform: scale(1.05); }",
    defaults: { duration: 1.2, easing: "ease-in-out", delay: 0, iterations: "infinite", direction: "alternate" },
  },
  {
    id: "shake",
    name: "Shake",
    keyframes: "0%, 100% { transform: translateX(0); } 20%, 60% { transform: translateX(-6px); } 40%, 80% { transform: translateX(6px); }",
    defaults: { duration: 0.6, easing: "ease-in-out", delay: 0, iterations: "1", direction: "normal" },
  },
  {
    id: "flip",
    name: "Flip",
    keyframes: "from { transform: perspective(400px) rotateY(90deg); opacity: 0; } to { transform: perspective(400px) rotateY(0); opacity: 1; }",
    defaults: { duration: 0.7, easing: "ease-out", delay: 0, iterations: "1", direction: "normal" },
  },
  {
    id: "rubber-band",
    name: "Rubber Band",
    keyframes: "0% { transform: scale(1); } 30% { transform: scaleX(1.25) scaleY(0.75); } 40% { transform: scaleX(0.75) scaleY(1.25); } 60% { transform: scaleX(1.15) scaleY(0.85); } 100% { transform: scale(1); }",
    defaults: { duration: 0.9, easing: "ease-in-out", delay: 0, iterations: "1", direction: "normal" },
  },
  {
    id: "heartbeat",
    name: "Heartbeat",
    keyframes: "0% { transform: scale(1); } 14% { transform: scale(1.12); } 28% { transform: scale(1); } 42% { transform: scale(1.12); } 70% { transform: scale(1); }",
    defaults: { duration: 1.3, easing: "ease-in-out", delay: 0, iterations: "infinite", direction: "normal" },
  },
];

export const EASING_OPTIONS = [
  { value: "linear", label: "Linear" },
  { value: "ease", label: "Ease" },
  { value: "ease-in", label: "Ease In" },
  { value: "ease-out", label: "Ease Out" },
  { value: "ease-in-out", label: "Ease In Out" },
  { value: "cubic-bezier(0.68,-0.55,0.27,1.55)", label: "Back (overshoot)" },
];

export const DIRECTION_OPTIONS = [
  { value: "normal", label: "Normal" },
  { value: "reverse", label: "Reverse" },
  { value: "alternate", label: "Alternate" },
  { value: "alternate-reverse", label: "Alternate Reverse" },
];

export const TRIGGER_OPTIONS = [
  { value: "load", label: "On load" },
  { value: "scroll", label: "On scroll into view" },
  { value: "hover", label: "On hover" },
  { value: "focus", label: "On focus" },
];

/** A fully-resolved animation configuration for one element. */
export interface AnimationConfig {
  presetId: string;
  duration: number;
  easing: string;
  delay: number;
  iterations: string;
  direction: string;
  trigger: string;
}

/** Encode a config into a Tailwind arbitrary animation utility body. */
export function encodeAnimation(config: AnimationConfig): string {
  return [
    config.presetId,
    `${config.duration}s`,
    config.easing,
    config.delay > 0 ? `${config.delay}s` : "0s",
    config.iterations,
    config.direction,
  ].join("_");
}

/** Decode an `animate-[...]` arbitrary body back into a config (partial). */
export function decodeAnimation(encoded: string): AnimationConfig | null {
  const parts = encoded.split("_");
  if (parts.length < 4) return null;
  const [presetId, duration, easing, delay, iterations = "1", direction = "normal"] = parts;
  if (!presetId || !ANIMATION_PRESETS.some((p) => p.id === presetId)) return null;
  return {
    presetId,
    duration: Number(duration?.replace("s", "")) || 0.5,
    easing: easing || "ease",
    delay: Number(delay?.replace("s", "")) || 0,
    iterations: iterations || "1",
    direction: direction || "normal",
    trigger: "load",
  };
}

/** The full Tailwind utility for a config (including any variant prefix). */
export function animationUtility(config: AnimationConfig): { base: string; variant: string } {
  const encoded = encodeAnimation(config);
  const variant = config.trigger === "hover" ? "hover" : config.trigger === "focus" ? "focus" : "";
  return { base: `animate-[${encoded}]`, variant };
}

/**
 * The scroll-trigger runtime script: elements carrying
 * `data-tw-scroll-anim` receive their animate class when scrolled into view.
 * Shared by the canvas bridge and the exported site.
 */
export const SCROLL_ANIMATION_SCRIPT = `(function () {
  function activate(el) {
    var encoded = el.getAttribute('data-tw-scroll-anim');
    if (!encoded) return;
    el.classList.add('animate-[' + encoded + ']');
  }
  function init() {
    var els = document.querySelectorAll('[data-tw-scroll-anim]');
    if (!('IntersectionObserver' in window)) {
      els.forEach(activate);
      return;
    }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          activate(entry.target);
          io.unobserve(entry.target);
        }
      });
    }, { threshold: 0.15 });
    els.forEach(function (el) { io.observe(el); });
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();`;

const KEYFRAMES_START = "/* twstudio:animations:start */";
const KEYFRAMES_END = "/* twstudio:animations:end */";

/** CSS block with @keyframes for the given preset ids (managed section). */
export function keyframesBlock(presetIds: string[]): string {
  if (presetIds.length === 0) return "";
  const rules = presetIds
    .map((id) => ANIMATION_PRESETS.find((p) => p.id === id))
    .filter((p): p is AnimationPreset => !!p)
    .map((p) => `@keyframes ${p.id} { ${p.keyframes} }`)
    .join("\\n");
  if (rules.length === 0) return "";
  return `${KEYFRAMES_START}\\n${rules}\\n${KEYFRAMES_END}`;
}

/**
 * Ensures the project's global CSS contains the @keyframes for every preset
 * used by the given class lists. Idempotent: the managed block is replaced,
 * user CSS outside the markers is untouched.
 */
export function ensureKeyframes(globalCss: string, presetIds: string[]): string {
  const block = keyframesBlock(presetIds);
  const startIdx = globalCss.indexOf(KEYFRAMES_START);
  const endIdx = globalCss.indexOf(KEYFRAMES_END);
  let base = globalCss;
  if (startIdx !== -1 && endIdx !== -1) {
    base = globalCss.slice(0, startIdx) + globalCss.slice(endIdx + KEYFRAMES_END.length);
  }
  if (block === "") return base.replace(/\\n{3,}/g, "\\n\\n").trimEnd();
  const separator = base.trim().length > 0 ? "\\n\\n" : "";
  return `${base.trimEnd()}${separator}${block}\\n`;
}

/** Extracts the preset ids referenced by an `animate-[...]` class list. */
export function extractPresetIds(classes: string[]): string[] {
  const ids = new Set<string>();
  for (const token of classes) {
    const m = token.match(/animate-\[([a-z-]+)(?:_|\])/);
    if (m?.[1] && ANIMATION_PRESETS.some((p) => p.id === m[1])) ids.add(m[1]);
  }
  return [...ids];
}
