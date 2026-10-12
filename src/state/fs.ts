/** Filesystem helpers used by the store (native commands). */

import { invoke } from "@tauri-apps/api/core";

/** Renames a file inside <projectDir>/assets. */
export async function rename(projectDir: string, oldName: string, newName: string): Promise<boolean> {
  try {
    await invoke("rename_asset", { projectDir, oldName, newName });
    return true;
  } catch {
    return false;
  }
}
