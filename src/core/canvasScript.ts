/**
 * Loads the canvas bridge source (plain JS file, imported raw so it can also
 * be copied to public/canvas-bridge.js by the postinstall script).
 */
import source from "./canvasBridge.js?raw";

export function canvasEditorScript(): string {
  return source;
}
