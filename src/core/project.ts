/**
 * Project lifecycle: creation, validation, schema migration.
 *
 * Project format (schema v1): a directory named `<name>.tws/` containing:
 *   project.json   — the full project document (schemaVersion 1)
 *   assets/        — images, fonts and other files
 *   .recovery/     — autosave recovery snapshots
 *
 * Exports are written to a separate user-chosen directory and never modify
 * the project itself.
 */

import {
  SCHEMA_VERSION,
  defaultInputCss,
  nid,
  walkTree,
  type EditorPage,
  type Project,
} from "./types";
import { emptyRoot } from "./parse";

export const PROJECT_FILE = "project.json";
export const PROJECT_EXTENSION = ".tws";

/** Creates a starter page from a name. */
export function createPage(name: string, fileName?: string): EditorPage {
  return {
    id: nid("page"),
    name,
    fileName: fileName ?? slugToFileName(name),
    meta: { title: name, lang: "en", description: "" },
    root: emptyRoot(),
    css: "",
    js: "",
    headExtras: [],
  };
}

export function slugToFileName(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `${slug === "" ? "page" : slug}.html`;
}

/** Creates a new project with one home page. */
export function createProject(name: string): Project {
  const home = createPage("Home", "index.html");
  home.meta.title = name;
  const now = new Date().toISOString();
  return {
    schemaVersion: SCHEMA_VERSION,
    name,
    createdAt: now,
    updatedAt: now,
    pages: [home],
    assets: [],
    components: [],
    settings: {
      inputCss: defaultInputCss(),
      safelist: [],
      googleFonts: [],
      themeColors: [
        { name: "brand-500", value: "#3b82f6" },
      ],
      themeFonts: [],
      themeSpacing: [],
      themeVars: [],
    },
    globalCss: "",
    globalJs: "",
    homepageId: home.id,
  };
}

export interface ValidationIssue {
  level: "error" | "warning";
  message: string;
  path?: string;
}

/** Validates a parsed project object; returns issues (errors block opening). */
export function validateProject(data: unknown): { project: Project | null; issues: ValidationIssue[] } {
  const issues: ValidationIssue[] = [];
  if (typeof data !== "object" || data === null) {
    return { project: null, issues: [{ level: "error", message: "Project file is not a JSON object." }] };
  }
  const obj = data as Record<string, unknown>;
  if (typeof obj["schemaVersion"] !== "number") {
    return { project: null, issues: [{ level: "error", message: "Missing schemaVersion." }] };
  }
  const version = obj["schemaVersion"] as number;
  if (version > SCHEMA_VERSION) {
    issues.push({
      level: "warning",
      message: `Project schema v${version} is newer than this app supports (v${SCHEMA_VERSION}). Some data may not load.`,
    });
  }
  if (!Array.isArray(obj["pages"]) || (obj["pages"] as unknown[]).length === 0) {
    issues.push({ level: "error", message: "Project has no pages." });
    return { project: null, issues };
  }
  const pages = (obj["pages"] as EditorPage[]).filter((p) => p && typeof p === "object" && p.root);
  if (pages.length === 0) {
    return { project: null, issues: [{ level: "error", message: "No valid pages in project." }] };
  }
  if (pages.length !== (obj["pages"] as unknown[]).length) {
    issues.push({ level: "warning", message: "Some pages were skipped because they were malformed." });
  }
  const project = data as Project;
  // Repairs after structural validation.
  if (!project.homepageId || !pages.some((p) => p.id === project.homepageId)) {
    project.homepageId = pages[0]!.id;
    issues.push({ level: "warning", message: "Homepage was missing; defaulted to the first page." });
  }
  project.pages = pages;
  project.assets = Array.isArray(project.assets) ? project.assets : [];
  project.components = Array.isArray(project.components) ? project.components : [];
  project.settings = project.settings ?? {
    inputCss: defaultInputCss(),
    safelist: [],
    googleFonts: [],
    themeColors: [],
    themeFonts: [],
  };
  project.settings.safelist ??= [];
  project.settings.googleFonts ??= [];
  project.settings.themeColors ??= [];
  project.settings.themeFonts ??= [];
  // Additive v1 fields: older projects open with empty token lists.
  project.settings.themeSpacing ??= [];
  project.settings.themeVars ??= [];
  project.settings.inputCss ??= defaultInputCss();
  project.globalCss ??= "";
  project.globalJs ??= "";
  for (const page of project.pages) {
    page.meta ??= { title: page.name, lang: "en", description: "" };
    page.headExtras ??= [];
    page.css ??= "";
    page.js ??= "";
  }
  return { project, issues };
}

/** Migrates a project to the current schema (in place, documented). */
export function migrateProject(project: Project): { migrated: boolean; notes: string[] } {
  const notes: string[] = [];
  let migrated = false;
  if (project.schemaVersion < SCHEMA_VERSION) {
    notes.push(`Migrated project schema from v${project.schemaVersion} to v${SCHEMA_VERSION}.`);
    project.schemaVersion = SCHEMA_VERSION;
    migrated = true;
  }
  return { migrated, notes };
}

/** Builds the CSS `@theme` block from project settings. */
export function buildThemeCss(project: Project): string {
  const lines: string[] = [];
  for (const c of project.settings.themeColors) {
    if (!/^[a-z0-9-]+$/i.test(c.name)) continue;
    lines.push(`  --color-${c.name}: ${sanitizeCssValue(c.value)};`);
  }
  for (const f of project.settings.themeFonts) {
    if (!/^[a-z0-9-]+$/i.test(f.name)) continue;
    lines.push(`  --font-${f.name}: ${sanitizeCssValue(f.value)};`);
  }
  for (const s of project.settings.themeSpacing) {
    if (!/^[a-z0-9-]+$/i.test(s.name)) continue;
    lines.push(`  --spacing-${s.name}: ${sanitizeCssValue(s.value)};`);
  }
  for (const v of project.settings.themeVars) {
    if (!/^[a-z0-9-]+$/i.test(v.name)) continue;
    lines.push(`  --${v.name}: ${sanitizeCssValue(v.value)};`);
  }
  if (lines.length === 0) return "";
  return `@theme {\n${lines.join("\n")}\n}`;
}

function sanitizeCssValue(value: string): string {
  // Allowlist: CSS values for tokens may only contain these characters.
  // Anything else (braces, semicolons, selectors, comment markers) is dropped,
  // so a token value can never escape its declaration.
  return value
    .replace(/[^a-zA-Z0-9#(),%.\-_/ ]/g, " ")
    .replace(/\/\*|\*\//g, " ")
    .trim();
}

/** Safelist CSS for v4 `@source inline()`. */
export function buildSafelistCss(project: Project): string {
  const classes = project.settings.safelist.filter((c) => /^[\w:[\]&>*.()%$@!,'"_\-/ =+~#;^$]+$/.test(c));
  // Las animaciones on-scroll se aplican EN TIEMPO DE EJECUCIÓN: el script
  // `scroll-animations.js` añade la clase `animate-[...]` cuando el elemento
  // entra en pantalla. Tailwind no ve esa clase al compilar (no está en el
  // HTML), así que sin añadirla aquí la regla no existiría y la animación no
  // se reproduciría en el sitio exportado ni en el preview.
  for (const page of project.pages) {
    walkTree(page.root, (node) => {
      const encoded = node.attrs["data-tw-scroll-anim"];
      if (typeof encoded === "string" && encoded.length > 0) {
        classes.push(`animate-[${encoded}]`);
      }
    });
  }
  if (classes.length === 0) return "";
  const unique = [...new Set(classes)];
  const quoted = unique.map((c) => `"${c.replace(/"/g, '\\"')}"`).join(" ");
  return `@source inline(${quoted});`;
}

/** Google Fonts <link> href. */
export function googleFontsHref(families: string[]): string[] {
  return families
    .filter((f) => /^[\w ,-]+$/.test(f))
    .map((f) => `https://fonts.googleapis.com/css2?family=${encodeURIComponent(f).replace(/%20/g, "+")}:wght@300;400;500;600;700;800&display=swap`);
}
