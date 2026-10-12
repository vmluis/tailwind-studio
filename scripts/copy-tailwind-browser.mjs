// Copies the Tailwind browser runtime into public/ so the canvas and export
// pipeline can load it with a same-origin URL in dev and in the packaged app.
import { copyFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";

const src = "node_modules/@tailwindcss/browser/dist/index.global.js";
const dest = "public/tailwind-browser.js";

try {
  if (!existsSync(src)) {
    console.warn("[tailwind-studio] Tailwind browser runtime not found; skipping copy.");
    process.exit(0);
  }
  await mkdir("public", { recursive: true });
  await copyFile(src, dest);
  console.log("[tailwind-studio] Copied Tailwind browser runtime -> public/tailwind-browser.js");

  const bridgeSrc = "src/core/canvasBridge.js";
  if (existsSync(bridgeSrc)) {
    await copyFile(bridgeSrc, "public/canvas-bridge.js");
    console.log("[tailwind-studio] Copied canvas bridge -> public/canvas-bridge.js");
  }
} catch (err) {
  console.warn("[tailwind-studio] Could not copy Tailwind runtime:", err);
  process.exit(0);
}
