/**
 * Portable component files (.twcomp) — share component libraries between
 * projects. Plain JSON with validation; unknown fields are preserved.
 */

import type { ComponentDef } from "./types";

export const COMPONENT_FILE_FORMAT = "twcomp";
export const COMPONENT_FILE_VERSION = 1;

export interface ComponentFile {
  format: typeof COMPONENT_FILE_FORMAT;
  version: number;
  components: ComponentDef[];
}

/** Serializes component definitions to a .twcomp file body. */
export function serializeComponentFile(components: ComponentDef[]): string {
  const file: ComponentFile = {
    format: COMPONENT_FILE_FORMAT,
    version: COMPONENT_FILE_VERSION,
    components,
  };
  return JSON.stringify(file, null, 2);
}

export interface ParseResult {
  components: ComponentDef[];
  errors: string[];
}

/** Parses and validates a .twcomp file body. */
export function parseComponentFile(text: string): ParseResult {
  const errors: string[] = [];
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { components: [], errors: ["File is not valid JSON."] };
  }
  if (typeof data !== "object" || data === null) {
    return { components: [], errors: ["File is not a component library."] };
  }
  const obj = data as Record<string, unknown>;
  if (obj["format"] !== COMPONENT_FILE_FORMAT) {
    return { components: [], errors: [`Not a ${COMPONENT_FILE_FORMAT} file.`] };
  }
  if (typeof obj["version"] !== "number" || (obj["version"] as number) > COMPONENT_FILE_VERSION) {
    errors.push("File was created by a newer version of Tailwind Studio; some data may not load.");
  }
  if (!Array.isArray(obj["components"])) {
    return { components: [], errors: ["File contains no components array."] };
  }
  const components: ComponentDef[] = [];
  for (const entry of obj["components"] as unknown[]) {
    if (typeof entry !== "object" || entry === null) continue;
    const def = entry as Record<string, unknown>;
    if (typeof def["id"] !== "string" || typeof def["name"] !== "string" || typeof def["root"] !== "object") {
      errors.push("Skipped a malformed component entry.");
      continue;
    }
    components.push({
      id: def["id"] as string,
      name: def["name"] as string,
      root: def["root"] as ComponentDef["root"],
      props: Array.isArray(def["props"]) ? (def["props"] as ComponentDef["props"]) : [],
      createdAt: typeof def["createdAt"] === "string" ? (def["createdAt"] as string) : new Date().toISOString(),
    });
  }
  if (components.length === 0) errors.push("No valid components found in file.");
  return { components, errors };
}
