/**
 * Logger — forwards diagnostics to the native log (stderr) so the packaged
 * app's behavior can be inspected without a debugger.
 */

import { error as logError, info as logInfo, attachConsole } from "@tauri-apps/plugin-log";

let attached = false;

/** Attaches once; forwards window errors/unhandled rejections to the log. */
export async function initLogger(): Promise<void> {
  if (attached) return;
  attached = true;
  try {
    // Mirror console output into the native log.
    await attachConsole();
    window.addEventListener("error", (e) => {
      void logError(`window.onerror: ${e.message} @ ${e.filename}:${e.lineno}`);
    });
    window.addEventListener("unhandledrejection", (e) => {
      void logError(`unhandledrejection: ${String((e as PromiseRejectionEvent).reason)}`);
    });
  } catch {
    // Logging is diagnostics only — never block startup.
  }
}

export const diag = {
  info: (msg: string): void => void logInfo(`[diag] ${msg}`).catch(() => {}),
  error: (msg: string): void => void logError(`[diag] ${msg}`).catch(() => {}),
};
