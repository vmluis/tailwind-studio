import { describe, expect, it } from "vitest";
import {
  ANIMATION_PRESETS,
  decodeAnimation,
  encodeAnimation,
  ensureKeyframes,
  extractPresetIds,
  keyframesBlock,
  animationUtility,
  type AnimationConfig,
} from "../src/core/animations";

const base: AnimationConfig = {
  presetId: "fade-in",
  duration: 0.6,
  easing: "ease-out",
  delay: 0,
  iterations: "1",
  direction: "normal",
  trigger: "load",
};

describe("animation encoding", () => {
  it("round-trips a config", () => {
    const decoded = decodeAnimation(encodeAnimation(base));
    expect(decoded).toEqual(base);
  });

  it("round-trips infinite alternate configs", () => {
    const config: AnimationConfig = {
      presetId: "pulse-soft",
      duration: 1.2,
      easing: "cubic-bezier(0.68,-0.55,0.27,1.55)",
      delay: 0.3,
      iterations: "infinite",
      direction: "alternate",
      trigger: "hover",
    };
    const decoded = decodeAnimation(encodeAnimation(config));
    expect(decoded?.presetId).toBe("pulse-soft");
    expect(decoded?.duration).toBe(1.2);
    expect(decoded?.easing).toBe(config.easing);
    expect(decoded?.iterations).toBe("infinite");
    expect(decoded?.direction).toBe("alternate");
  });

  it("rejects unknown presets and malformed bodies", () => {
    expect(decodeAnimation("not-a-real-preset_1s_ease")).toBeNull();
    expect(decodeAnimation("fade-in")).toBeNull();
    expect(decodeAnimation("")).toBeNull();
  });

  it("builds a hover variant utility", () => {
    const util = animationUtility({ ...base, trigger: "hover" });
    expect(util.variant).toBe("hover");
    expect(util.base).toBe("animate-[fade-in_0.6s_ease-out_0s_1_normal]");
  });

  it("extracts preset ids from class lists", () => {
    expect(extractPresetIds(["flex", "animate-[slide-up_0.5s_ease-out_0s_1_normal]", "animate-spin"])).toEqual([
      "slide-up",
    ]);
    expect(extractPresetIds(["hover:animate-[fade-in_0.6s_ease-out_0s_1_normal]"])).toEqual(["fade-in"]);
    expect(extractPresetIds(["animate-[bogus_1s]"])).toEqual([]);
  });
});

describe("keyframe management", () => {
  it("writes a managed block with the used keyframes", () => {
    const block = keyframesBlock(["fade-in", "slide-up"]);
    expect(block).toContain("@keyframes fade-in");
    expect(block).toContain("@keyframes slide-up");
  });

  it("returns an empty block for no presets", () => {
    expect(keyframesBlock([])).toBe("");
  });

  it("replaces the managed block without touching user CSS", () => {
    const user = ".hero { color: red; }";
    const once = ensureKeyframes(user, ["fade-in"]);
    expect(once).toContain(".hero { color: red; }");
    expect(once).toContain("@keyframes fade-in");
    // Idempotent + updatable.
    const twice = ensureKeyframes(once, ["slide-up"]);
    expect(twice).not.toContain("@keyframes fade-in");
    expect(twice).toContain("@keyframes slide-up");
    expect(twice).toContain(".hero { color: red; }");
    expect(twcBlockCount(twice)).toBe(1);
  });

  it("removes the block when no presets remain", () => {
    const once = ensureKeyframes(".a {}", ["fade-in"]);
    const none = ensureKeyframes(once, []);
    expect(none).not.toContain("@keyframes");
    expect(none).not.toContain("twstudio:animations");
    expect(none).toContain(".a {}");
  });

  it("defines unique preset ids", () => {
    const ids = ANIMATION_PRESETS.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBeGreaterThanOrEqual(10);
  });
});

function twcBlockCount(css: string): number {
  return css.split("/* twstudio:animations:start */").length - 1;
}
