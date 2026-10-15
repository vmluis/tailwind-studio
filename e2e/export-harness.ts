/**
 * E2E harness — runs the real export pipeline (including Tailwind compilation)
 * inside a browser page and exposes the generated files on `window`.
 *
 * Used by e2e/export-render.spec.ts. Not part of the product bundle.
 */

import { createProject } from "../src/core/project";
import { exportProject } from "../src/core/export";
import { insertHtmlIntoProject, seedContentProject } from "../tests/helpers";

interface HarnessResult {
  report: { files: string[]; warnings: string[]; totalBytes: number; cssClasses: number };
  files: { path: string; content: string }[];
}

declare global {
  interface Window {
    runExport: () => Promise<HarnessResult>;
    __e2eReady: boolean;
  }
}

function decodeBase64(data: string): string {
  const binary = atob(data);
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

const ONE_PX_PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

window.runExport = async (options?: Partial<{
  minifyCss: boolean;
  minifyHtml: boolean;
  skipUnusedAssets: boolean;
  exportLabels: boolean;
  absolutePaths: boolean;
  websiteUrl: string;
  cacheBust?: string;
  dark?: boolean;
  liveReload?: boolean;
  darkBackground?: boolean;
}>): Promise<HarnessResult> => {
  // A realistic project: hero + heading + button + image, with theme token.
  const project = seedContentProject("E2E Site");
  project.settings.themeColors = [...project.settings.themeColors, { name: "brand-600", value: "#2563eb" }];
  project.globalCss = ".e2e-global { letter-spacing: 0.02em; }";
  // Label the hero so label-export can be verified.
  const { walkTree } = await import("../src/core/types");
  walkTree(project.pages[0]!.root, (node) => {
    if (node.tag === "section") node.label = "Hero";
  });
  // Instancia de componente real: lleva data-twprops, que NUNCA debe
  // aparecer en el código exportado (regresión reportada por el usuario).
  const { parseFragment } = await import("../src/core/parse");
  const card = parseFragment('<div class="rounded-xl border p-6"><h3>Card title</h3></div>').nodes[0]!;
  card.componentInstanceId = "comp_seed";
  card.attrs["data-twprops"] = '{"prop_seed":"Card title"}';
  project.pages[0]!.root.children.push(card);
  // Animación on-scroll: data-tw-scroll-anim SÍ es contrato de exportación
  // (lo consume assets/scroll-animations.js en el sitio publicado).
  const scrollEl = parseFragment(
    '<div class="mt-24" data-tw-scroll-anim="fade-in_0.6s_ease-out_0s_1_normal">Scroll me</div>',
  ).nodes[0]!;
  project.pages[0]!.root.children.push(scrollEl);

  const collected: { path: string; data_base64: string }[] = [];
  const report = await exportProject(
    project,
    "/virtual/project.tws",
    {
      destDir: "/virtual/out",
      minifyCss: options?.minifyCss ?? false,
      minifyHtml: options?.minifyHtml ?? false,
      skipUnusedAssets: options?.skipUnusedAssets ?? true,
      exportLabels: options?.exportLabels ?? false,
      absolutePaths: options?.absolutePaths ?? false,
      websiteUrl: options?.websiteUrl ?? "",
      cacheBust: options?.cacheBust,
      dark: options?.dark === true,
      liveReload: options?.liveReload === true,
      // Pasar undefined (no false) para que exportProject aplique su default.
      darkBackground: options?.darkBackground,
    },
    {
      readAsset: async (_dir, name) => {
        if (name.endsWith(".png")) return `data:image/png;base64,${ONE_PX_PNG}`;
        return "data:application/octet-stream;base64,";
      },
      writeFiles: async (_dir, files) => {
        collected.push(...files);
        return { written: files.map((f) => f.path), total_bytes: files.length };
      },
      listDir: async () => ["index.html", "assets"],
    },
  );

  return {
    report: { files: report.files, warnings: report.warnings, totalBytes: report.totalBytes, cssClasses: report.cssClasses },
    files: collected
      .filter((f) => /\.(html|css|xml|txt|js)$/.test(f.path))
      .map((f) => ({ path: f.path, content: decodeBase64(f.data_base64) })),
  };
};

window.__e2eReady = true;
void insertHtmlIntoProject;
void createProject;
