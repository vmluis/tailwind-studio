/**
 * Application store — single source of truth for the editor.
 *
 * Structure:
 *  - project document + selection + clipboard + undo history
 *  - UI preferences (panels, theme, viewport, zoom, inspector state)
 *  - integration actions (open/save/import/export/autosave)
 *
 * All document mutations flow through `mutate()` which marks the project
 * dirty, bumps `updatedAt`, and is wrapped in history transactions by the
 * individual actions.
 */

import { create } from "zustand";
import { invoke } from "@tauri-apps/api/core";
import { History } from "../core/history";
import {
  cloneNode,
  findById,
  findParent,
  isElementNode,
  nid,
  walkTree,
  type ComponentDef,
  type ComponentPropDef,
  type EditorNode,
  type EditorPage,
  type Project,
} from "../core/types";
import {
  canDropInto,
  duplicateNodes,
  insertNode,
  moveNode,
  nestingViolation,
  removeNodes,
  reorderSibling,
  wrapNodes,
  type DropPosition,
} from "../core/tree";
import { writeProperty } from "../core/inspector";
import { canonicalVariantOrder, formatClass, parseClass } from "../core/classes";
import { TEMPLATES_BY_ID } from "../core/pageTemplates";
import { findReplaceInProject, type FindReplaceOptions } from "../core/findReplace";
import { parseComponentFile, serializeComponentFile } from "../core/componentFile";
import { tailwindEntryCss } from "../core/buildDoc";
import { serializeBodyContent } from "../core/serialize";
import { compileTailwindCss } from "../core/compile";
import { bytesToBase64 } from "../core/export";
import {
  ANIMATION_PRESETS,
  encodeAnimation,
  ensureKeyframes,
  extractPresetIds,
  type AnimationConfig,
} from "../core/animations";
import { buildReactFiles, resolveComponents, type ReactDialect } from "../core/exportReact";
import { rename } from "./fs";
import { invalidateAsset } from "./assets";
import { SPECS_BY_ID, type SectionId } from "../core/specs";
import { parseFragment, parseHtml } from "../core/parse";
import { applyBackgroundEffect, setBackgroundImageToken } from "../core/bgFx";
import { BUILTIN_COMPONENTS, type LibraryComponent } from "../core/components";
import { createProject, validateProject, migrateProject, PROJECT_FILE } from "../core/project";
import { mergeInstanceContent, resolveInstanceNode } from "../core/componentSync";
import { exportProject, exportInvoke, type ExportOptions, type ExportReport } from "../core/export";
import { previewStartUrl } from "../core/preview";
import { importFromDirectory, importHtmlFiles, importInvoke, type ImportResult } from "../core/import";

// ---------------------------------------------------------------------------
// UI state
// ---------------------------------------------------------------------------

export type Appearance = "dark" | "light";

/**
 * Petición de confirmación en-app. Los `window.confirm` nativos NO funcionan
 * en el webview de Tauri (WKWebView no muestra diálogos JS): todas las
 * confirmaciones pasan por aquí para garantizar el mismo comportamiento en
 * desarrollo (navegador) y en la app empaquetada.
 */
export interface ConfirmRequest {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
}

/** Petición de texto en-app (sustituye a `window.prompt`). */
export interface PromptRequest {
  title: string;
  message?: string;
  defaultValue?: string;
  placeholder?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Permite confirmar con el campo vacío (p. ej. borrar una etiqueta). */
  allowEmpty?: boolean;
  onAccept: (value: string) => void;
}

export interface ViewportPreset {
  mode: "desktop" | "tablet" | "mobile" | "custom";
  width: number;
  height: number;
}

export const DEVICE_PRESETS: ViewportPreset[] = [
  { mode: "desktop", width: 1280, height: 800 },
  { mode: "tablet", width: 834, height: 1112 },
  { mode: "mobile", width: 390, height: 844 },
];

interface UiState {
  appearance: Appearance;
  leftOpen: boolean;
  leftTab: "library" | "outline" | "files";
  leftWidth: number;
  rightOpen: boolean;
  rightTab: "design" | "animation" | "attributes" | "code" | "tokens";
  rightWidth: number;
  codeOpen: boolean;
  codeHeight: number;
  codeTab: "html" | "css" | "js";
  viewport: ViewportPreset;
  zoom: number;
  previewDark: boolean;
  inspectorSection: SectionId;
  activeVariants: string[];
  libraryQuery: string;
  outlineQuery: string;
  statusMessage: { text: string; kind: "info" | "success" | "error"; at: number } | null;
  dialogs: {
    newProject: boolean;
    export: boolean;
    import: boolean;
    settings: boolean;
    recovery: string[] | null;
    issues: boolean;
    commandPalette: boolean;
    shortcuts: boolean;
    fonts: boolean;
    findReplace: boolean;
    componentExport: boolean;
    pageTemplate: boolean;
    optimizeAsset: boolean;
  };
  lastExport: ExportReport | null;
  /** Asset awaiting optimization (opens the dialog). */
  optimizeTarget: string | null;
  /** True while the browser preview server is running (enables live reload). */
  previewActive: boolean;
  /** Generic in-app confirmations (see ConfirmRequest). */
  confirmRequest: ConfirmRequest | null;
  /** Generic in-app text prompts (see PromptRequest). */
  promptRequest: PromptRequest | null;
}

const DEFAULT_UI: UiState = {
  appearance: "dark",
  leftOpen: true,
  leftTab: "library",
  leftWidth: 280,
  rightOpen: true,
  rightTab: "design",
  rightWidth: 320,
  codeOpen: true,
  codeHeight: 260,
  codeTab: "html",
  viewport: DEVICE_PRESETS[0]!,
  zoom: 1,
  previewDark: true,
  inspectorSection: "layout",
  activeVariants: [],
  libraryQuery: "",
  outlineQuery: "",
  statusMessage: null,
  dialogs: {
    newProject: false,
    export: false,
    import: false,
    settings: false,
    recovery: null,
    issues: false,
    commandPalette: false,
    shortcuts: false,
    fonts: false,
    findReplace: false,
    componentExport: false,
    pageTemplate: false,
    optimizeAsset: false,
  },
  lastExport: null,
  optimizeTarget: null,
  previewActive: false,
  confirmRequest: null,
  promptRequest: null,
};

// ---------------------------------------------------------------------------
// Store
// ---------------------------------------------------------------------------

export interface AppState extends UiState {
  project: Project | null;
  /** Project directory (…/name.tws). */
  projectDir: string | null;
  dirty: boolean;
  activePageId: string | null;
  selectedIds: string[];
  clipboard: EditorNode[];
  lastSavedAt: string | null;
  /** Interactive preview: links navigate, page JS runs, editing paused. */
  previewMode: boolean;
  /** Canvas box-model overlay (hover shows margins/paddings). */
  canvasBoxModel: boolean;
  /** Spacing drag-handle mode: padding or margin. */
  spacingMode: "padding" | "margin";
  /** Favorited library component ids (persisted in localStorage). */
  favorites: string[];
  history: History<Project>;
  /** Borrador de edición de un componente (editor dedicado a pantalla completa). */
  componentDraft: { defId: string; root: EditorNode } | null;

  // --- derived getters ---
  activePage: () => EditorPage | null;
  selectedNode: () => EditorNode | null;

  // --- ui ---
  setUi: (patch: Partial<UiState>) => void;
  setStatus: (text: string, kind?: "info" | "success" | "error") => void;
  togglePanel: (which: "left" | "right" | "code") => void;
  setViewport: (preset: ViewportPreset) => void;
  setZoom: (zoom: number) => void;
  setActiveVariants: (variants: string[]) => void;
  toggleVariant: (variant: string) => void;
  setDialog: (key: keyof UiState["dialogs"], value: boolean | string[] | null) => void;
  /** Opens the optimize dialog for an asset. */
  openOptimize: (assetName: string) => void;
  /** Renames an asset in the project list (references already rewritten). */
  setAssetName: (oldName: string, newName: string) => void;
  setPreviewMode: (enabled: boolean) => void;
  toggleFavorite: (componentId: string) => void;
  /** Opens an in-app confirmation dialog (Tauri webviews ignore window.confirm). */
  requestConfirm: (req: ConfirmRequest) => void;
  /** Opens an in-app text prompt (Tauri webviews ignore window.prompt). */
  requestPrompt: (req: PromptRequest) => void;
  /** Dismisses any open confirm/prompt without acting. */
  dismissRequests: () => void;

  // --- project lifecycle ---
  newProject: (name: string) => void;
  openProjectDir: (dir: string) => Promise<{ ok: boolean; error?: string }>;
  saveProject: () => Promise<boolean>;
  saveProjectAs: (dir: string) => Promise<boolean>;
  closeProject: () => void;
  setProjectName: (name: string) => void;

  // --- pages ---
  setActivePage: (id: string) => void;
  addPage: (name?: string) => void;
  /** Creates a page from a full-page template. */
  addPageFromTemplate: (templateId: string, name?: string) => string | null;
  duplicatePage: (id: string) => void;
  renamePage: (id: string, name: string) => void;
  deletePage: (id: string) => void;
  setPageMeta: (id: string, patch: Partial<EditorPage["meta"]>) => void;
  setPageCss: (id: string, css: string) => void;
  setPageJs: (id: string, js: string) => void;
  setGlobalCss: (css: string) => void;
  setGlobalJs: (js: string) => void;
  setHomepage: (id: string) => void;
  togglePageHidden: (id: string) => void;

  // --- selection ---
  select: (ids: string[], mode?: "replace" | "toggle") => void;
  selectParent: () => void;
  clearSelection: () => void;

  // --- document mutations ---
  insertHtml: (html: string, parentId?: string, position?: DropPosition) => void;
  insertLibraryComponent: (componentId: string, parentId?: string, position?: DropPosition) => void;
  insertAtDrop: (componentId: string, target: { parentId: string; position: DropPosition }) => void;
  deleteSelected: () => void;
  duplicateSelected: () => void;
  wrapSelection: (tag: string) => void;
  unwrapSelection: () => void;
  moveSelected: (parentId: string, position: DropPosition) => void;
  moveNodeTo: (nodeId: string, targetParentId: string, position: DropPosition) => void;
  reorderSelected: (refId: string, place: "before" | "after") => void;
  /** Moves a node one position up/down within its parent (outline arrows). */
  moveSibling: (id: string, direction: "up" | "down") => void;
  copySelection: () => void;
  paste: (parentId?: string) => void;

  // --- property edits ---
  applyUtility: (specId: string, side: string, value: string | null, variants?: string[]) => void;
  setAttr: (name: string, value: string | null) => void;
  setTextOf: (id: string, text: string) => void;
  setClassesOf: (id: string, classes: string[]) => void;
  setLabel: (id: string, label: string) => void;
  /** Canvas resize drag: sets width/height in px with coalesced history. */
  resizeElement: (id: string, widthPx: number | null, heightPx: number | null) => void;
  /** Spacing drag handle: sets a padding/margin side (coalesced per drag). */
  adjustSpacing: (id: string, prop: "padding" | "margin", side: string, value: string) => void;
  /** Sets the background image from a project asset (layer-aware). */
  setBackgroundImage: (nodeId: string, value: string | null) => void;
  /** Applies a blur/drop-shadow effect to the background layer only. */
  setBackgroundEffect: (nodeId: string, effect: string | null) => void;

  // --- animations ---
  /** Applies an animation config to the selected element. */
  applyAnimation: (nodeId: string, config: AnimationConfig) => void;
  /** Removes the element's animation classes. */
  removeAnimation: (nodeId: string) => void;
  /** Re-triggers the element's animation on the canvas. */
  replayAnimation: (nodeId: string) => void;

  // --- tokens ---
  addSpacingToken: (name: string, value: string) => void;
  removeSpacingToken: (name: string) => void;
  addVarToken: (name: string, value: string) => void;
  removeVarToken: (name: string) => void;
  toggleLock: (id: string) => void;

  // --- code edits ---
  applyPageHtml: (html: string) => boolean;

  // --- components ---
  createComponentFromSelection: (name: string) => ComponentDef | null;
  /** Abre el editor dedicado de una definición de componente (borrador). */
  startComponentEdit: (defId: string) => void;
  /** Guarda el borrador en la definición y cierra el editor. */
  saveComponentEdit: () => void;
  /** Cierra el editor descartando el borrador. */
  closeComponentEdit: () => void;
  insertComponentInstance: (defId: string, parentId?: string) => void;
  renameComponent: (defId: string, name: string) => void;
  deleteComponent: (defId: string) => void;
  syncComponentInstances: (defId: string) => void;
  setComponentPropValue: (instanceId: string, propId: string, value: string) => void;
  detachInstance: (instanceId: string) => void;
  /** Exports component definitions to a .twcomp file. */
  exportComponentFile: (defIds: string[]) => Promise<void>;
  /** Imports components from a .twcomp file. */
  importComponentFile: () => Promise<void>;
  /** Runs find & replace over the project. */
  runFindReplace: (opts: Omit<FindReplaceOptions, "pageId"> & { pageId?: string | null }) => { replaced: number };

  // --- assets ---
  importAssets: (paths: string[]) => Promise<void>;
  deleteAsset: (name: string) => Promise<void>;
  renameAsset: (oldName: string, newName: string) => Promise<boolean>;
  setImageAsset: (nodeId: string, assetName: string) => void;

  // --- settings ---
  addThemeColor: (name: string, value: string) => void;
  removeThemeColor: (name: string) => void;
  addThemeFont: (name: string, value: string) => void;
  removeThemeFont: (name: string) => void;
  addGoogleFont: (family: string) => void;
  removeGoogleFont: (family: string) => void;
  addSafelistClass: (token: string) => void;
  removeSafelistClass: (token: string) => void;
  setInputCss: (css: string) => void;

  // --- history ---
  undo: () => void;
  redo: () => void;
  canUndo: () => boolean;
  canRedo: () => boolean;

  // --- import/export ---
  importHtml: (files: { name: string; content: string }[]) => ImportResult;
  importSiteDir: (dir: string) => Promise<ImportResult>;
  exportSite: (destDir: string, opts?: Partial<ExportOptions>) => Promise<ExportReport>;
  /** Builds the project, serves it on localhost and opens the default browser. */
  startBrowserPreview: () => Promise<void>;
  /** Stops the preview server. */
  stopBrowserPreview: () => Promise<void>;
  /** Opens the ACTIVE page in the browser without restarting the server. */
  focusPreviewPage: () => Promise<void>;
  /** Rebuilds the preview output (used by live reload). */
  rebuildPreview: () => Promise<void>;
  /** Exports the project as React components (JSX or TSX) + compiled CSS. */
  exportReactSite: (destDir: string, dialect: ReactDialect, opts?: { skipUnusedAssets?: boolean }) => Promise<{
    files: string[];
    warnings: string[];
    totalBytes: number;
  }>;

  // --- recovery ---
  autosave: () => Promise<void>;
  checkRecovery: () => Promise<void>;
  restoreRecovery: (name: string) => Promise<void>;
  discardRecovery: () => void;
}

let historyInstance: History<Project> | null = null;
/** Historial propio del editor de componentes (el borrador no vive en el proyecto). */
let draftHistoryInstance: History<{ root: EditorNode }> | null = null;

function createHistory(): History<Project> {
  // The owner always reads the LIVE project from the store, so snapshots
  // capture the current document rather than a stale reference.
  return new History<Project>(() => useStore.getState().project as Project);
}

function getHistory(): History<Project> {
  if (!historyInstance) {
    historyInstance = createHistory();
  }
  return historyInstance;
}

function createDraftHistory(): History<{ root: EditorNode }> {
  return new History<{ root: EditorNode }>(() => ({
    root: useStore.getState().componentDraft?.root as EditorNode,
  }));
}

function getDraftHistory(): History<{ root: EditorNode }> {
  if (!draftHistoryInstance) {
    draftHistoryInstance = createDraftHistory();
  }
  return draftHistoryInstance;
}

function resetDraftHistory(): void {
  draftHistoryInstance = createDraftHistory();
}

/**
 * Caché de la página sintética del editor de componentes. Los selectores de
 * Zustand necesitan una referencia ESTABLE entre renders (si no,
 * useSyncExternalStore ve un snapshot nuevo en cada render → bucle infinito,
 * error React #185). La identidad se invalida cuando cambia el borrador.
 */
let syntheticPageCache: { defId: string; root: EditorNode; page: EditorPage } | null = null;

function resetHistory(): void {
  historyInstance = createHistory();
}

export const useStore = create<AppState>((set, get) => {
  /** Applies a mutation to the active page root inside a history transaction. */
  function mutatePage(label: string, fn: (root: EditorNode) => EditorNode, coalesceKey?: string): void {
    const st = get();
    // Editor de componentes abierto: las mutaciones se aplican al borrador
    // (con su propio historial), nunca al proyecto.
    if (st.componentDraft) {
      const draft = st.componentDraft;
      const history = getDraftHistory();
      history.begin(label, coalesceKey);
      const newRoot = fn(draft.root);
      set({ componentDraft: { ...draft, root: newRoot } });
      history.commit();
      return;
    }
    const project = st.project;
    const page = st.activePage();
    if (!project || !page) return;
    const history = getHistory();
    history.begin(label, coalesceKey);
    const newRoot = fn(page.root);
    set({
      project: {
        ...project,
        updatedAt: new Date().toISOString(),
        pages: project.pages.map((p) => (p.id === page.id ? { ...p, root: newRoot } : p)),
      },
      dirty: true,
    });
    history.commit();
  }

  /** Mutates any node found in the tree (classes/attrs/text). */
  function mutateNode(
    nodeId: string,
    label: string,
    fn: (node: EditorNode) => void,
    coalesceKey?: string,
  ): void {
    mutatePage(
      label,
      (root) => {
        const next = cloneNode(root, true);
        const node = findById(next, nodeId);
        if (node) fn(node);
        return next;
      },
      coalesceKey,
    );
  }

  return {
    ...DEFAULT_UI,
    project: null,
    projectDir: null,
    dirty: false,
    activePageId: null,
    selectedIds: [],
    clipboard: [],
    lastSavedAt: null,
    previewMode: false,
    canvasBoxModel: false,
    spacingMode: "padding" as const,
    favorites: loadFavorites(),
    history: undefined as unknown as History<Project>,
    componentDraft: null,

    // ---------------- derived ----------------
    activePage: () => {
      const { project, activePageId, componentDraft } = get();
      // Editor de componentes: la «página activa» es una vista sintética sobre
      // el borrador, para que lienzo, inspector, outline y código operen sobre
      // la definición que se está editando.
      if (componentDraft && project) {
        const def = project.components.find((c) => c.id === componentDraft.defId);
        if (def) {
          // Referencia estable mientras el borrador no cambie (ver nota arriba).
          if (
            syntheticPageCache &&
            syntheticPageCache.defId === def.id &&
            syntheticPageCache.root === componentDraft.root
          ) {
            return syntheticPageCache.page;
          }
          const page: EditorPage = {
            id: `component:${def.id}`,
            name: def.name,
            fileName: `${def.id}.component`,
            meta: { title: def.name, lang: "en", description: "" },
            root: componentDraft.root,
            css: "",
            js: "",
            headExtras: [],
          };
          syntheticPageCache = { defId: def.id, root: componentDraft.root, page };
          return page;
        }
      }
      if (!project) return null;
      return project.pages.find((p) => p.id === activePageId) ?? project.pages[0] ?? null;
    },
    selectedNode: () => {
      const { selectedIds } = get();
      const page = get().activePage();
      if (!page || selectedIds.length === 0) return null;
      return findById(page.root, selectedIds[0]!);
    },

    // ---------------- ui ----------------
    setUi: (patch) => set(patch),
    setStatus: (text, kind = "info") =>
      set({ statusMessage: { text, kind, at: Date.now() } }),
    togglePanel: (which) =>
      set((s) =>
        which === "left"
          ? { leftOpen: !s.leftOpen }
          : which === "right"
            ? { rightOpen: !s.rightOpen }
            : { codeOpen: !s.codeOpen },
      ),
    setViewport: (preset) => set({ viewport: preset }),
    setZoom: (zoom) => set({ zoom: Math.min(3, Math.max(0.1, zoom)) }),
    setActiveVariants: (variants) => set({ activeVariants: variants }),
    toggleVariant: (variant) =>
      set((s) => {
        const active = s.activeVariants;
        if (active.includes(variant)) {
          // Clicking the active chip returns to base.
          return { activeVariants: active.filter((v) => v !== variant) };
        }
        // Breakpoints are mutually exclusive: picking one replaces the other
        // (sm:md:… stacks nonsense like `sm:md:p-4`). State variants stack.
        if (BREAKPOINT_VARIANTS.has(variant)) {
          return {
            activeVariants: [...active.filter((v) => !BREAKPOINT_VARIANTS.has(v)), variant],
          };
        }
        return { activeVariants: [...active, variant] };
      }),
    setDialog: (key, value) =>
      set((s) => ({ dialogs: { ...s.dialogs, [key]: value } })),
    openOptimize: (assetName) =>
      set({ optimizeTarget: assetName, dialogs: { ...get().dialogs, optimizeAsset: true } }),
    setAssetName: (oldName, newName) =>
      set((s) =>
        s.project
          ? {
              project: {
                ...s.project,
                assets: s.project.assets.map((a) => (a.name === oldName ? { ...a, name: newName, kind: "image" } : a)),
                updatedAt: new Date().toISOString(),
              },
              dirty: true,
            }
          : {},
      ),
    setPreviewMode: (enabled) => {
      set({ previewMode: enabled });
      useStore.getState().setStatus(
        enabled
          ? "Preview mode: links and scripts are live. Editing is paused."
          : "Design mode: editing enabled.",
        "info",
      );
    },
    toggleFavorite: (componentId) =>
      set((s) => {
        const favorites = s.favorites.includes(componentId)
          ? s.favorites.filter((f) => f !== componentId)
          : [...s.favorites, componentId];
        try {
          localStorage.setItem("tailwindstudio:favorites", JSON.stringify(favorites));
        } catch {
          // storage unavailable — favorites stay session-only
        }
        return { favorites };
      }),

    // ---------------- diálogos genéricos in-app ----------------
    requestConfirm: (req) => set({ confirmRequest: req, promptRequest: null }),
    requestPrompt: (req) => set({ promptRequest: req, confirmRequest: null }),
    dismissRequests: () => set({ confirmRequest: null, promptRequest: null }),

    // ---------------- project lifecycle ----------------
    newProject: (name) => {
      const project = createProject(name || "Untitled Site");
      resetHistory();
      set({
        project,
        projectDir: null,
        activePageId: project.homepageId,
        selectedIds: [],
        dirty: false,
        clipboard: [],
        // Invariante: nunca se entra a un proyecto nuevo con el editor de
        // componentes abierto (su borrador apuntaría a una definición ajena).
        componentDraft: null,
        statusMessage: { text: `Created project “${project.name}”. Save to choose a location.`, kind: "success", at: Date.now() },
      });
    },

    openProjectDir: async (dir) => {
      try {
        const raw = await invoke<string>("read_text_file", { path: `${dir}/${PROJECT_FILE}` });
        const parsed: unknown = JSON.parse(raw);
        const { project, issues } = validateProject(parsed);
        if (!project) {
          return { ok: false, error: issues.map((i) => i.message).join(" ") };
        }
        const { notes } = migrateProject(project);
        resetHistory();
        set({
          project,
          projectDir: dir,
          activePageId: project.homepageId,
          selectedIds: [],
          // Igual que newProject: el borrador de componentes no sobrevive a
          // abrir otro proyecto.
          componentDraft: null,
          dirty: false,
          statusMessage: {
            text: `Opened ${project.name}.${notes.length ? " " + notes.join(" ") : ""}${issues.length ? " Warnings: " + issues.filter((i) => i.level === "warning").map((i) => i.message).join(" ") : ""}`,
            kind: issues.some((i) => i.level === "error") ? "error" : "success",
            at: Date.now(),
          },
        });
        await get().checkRecovery();
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
      }
    },

    saveProject: async () => {
      const { project, projectDir } = get();
      if (!project) return false;
      if (!projectDir) return false;
      try {
        await invoke<number>("save_with_backup", {
          path: `${projectDir}/${PROJECT_FILE}`,
          contents: JSON.stringify(project, null, 2),
        });
        set({ dirty: false, lastSavedAt: new Date().toISOString() });
        get().setStatus(`Saved ${project.name}`, "success");
        await invoke("delete_recovery", { projectDir, name: "autosave.json" }).catch(() => {});
        return true;
      } catch (err) {
        get().setStatus(`Save failed: ${err instanceof Error ? err.message : String(err)}`, "error");
        return false;
      }
    },

    saveProjectAs: async (dir) => {
      const { project } = get();
      if (!project) return false;
      try {
        await invoke<number>("save_with_backup", {
          path: `${dir}/${PROJECT_FILE}`,
          contents: JSON.stringify(project, null, 2),
        });
        set({ projectDir: dir, dirty: false, lastSavedAt: new Date().toISOString() });
        get().setStatus(`Saved to ${dir}`, "success");
        return true;
      } catch (err) {
        get().setStatus(`Save failed: ${err instanceof Error ? err.message : String(err)}`, "error");
        return false;
      }
    },

    closeProject: () => {
      historyInstance = null;
      set({ project: null, projectDir: null, activePageId: null, selectedIds: [], dirty: false, componentDraft: null });
    },

    setProjectName: (name) =>
      set((s) => (s.project ? { project: { ...s.project, name, dirty: true }, dirty: true } : {})),

    // ---------------- pages ----------------
    setActivePage: (id) => set({ activePageId: id, selectedIds: [] }),
    addPage: (name) => {
      const { project } = get();
      if (!project) return;
      const page: EditorPage = {
        id: nid("page"),
        name: name || `Page ${project.pages.length + 1}`,
        fileName: name ? slugFile(name) : `page-${project.pages.length + 1}.html`,
        meta: { title: name || "New Page", lang: "en", description: "" },
        root: { id: nid(), tag: "body", attrs: {}, classes: [], children: [] },
        css: "",
        js: "",
        headExtras: [],
      };
      set({
        project: { ...project, pages: [...project.pages, page], updatedAt: new Date().toISOString() },
        activePageId: page.id,
        selectedIds: [],
        dirty: true,
      });
    },
    addPageFromTemplate: (templateId, name) => {
      const project = get().project;
      if (!project) return null;
      const template = TEMPLATES_BY_ID.get(templateId);
      if (!template) {
        get().setStatus("Unknown page template.", "error");
        return null;
      }
      const { nodes } = parseFragment(template.build(project.name));
      const page: EditorPage = {
        id: nid("page"),
        name: name ?? template.name,
        fileName: `${templateId}.html`,
        meta: { title: name ?? template.name, lang: "en", description: "" },
        root: { id: nid(), tag: "body", attrs: {}, classes: [], children: nodes },
        css: "",
        js: "",
        headExtras: [],
      };
      set({
        project: { ...project, pages: [...project.pages, page], updatedAt: new Date().toISOString() },
        activePageId: page.id,
        selectedIds: [],
        dirty: true,
      });
      get().setStatus(`Created “${page.name}” from a template.`, "success");
      return page.id;
    },
    duplicatePage: (id) => {
      const { project } = get();
      if (!project) return;
      const source = project.pages.find((p) => p.id === id);
      if (!source) return;
      const copy: EditorPage = {
        ...structuredClone(source),
        id: nid("page"),
        name: `${source.name} copy`,
        fileName: uniqueFileName(project, source.fileName),
        root: cloneNode(source.root),
      };
      set({
        project: { ...project, pages: [...project.pages, copy], updatedAt: new Date().toISOString() },
        dirty: true,
      });
    },
    renamePage: (id, name) =>
      set((s) =>
        s.project
          ? {
              project: {
                ...s.project,
                pages: s.project.pages.map((p) =>
                  p.id === id ? { ...p, name, meta: { ...p.meta, title: p.meta.title === p.name ? name : p.meta.title } } : p,
                ),
                updatedAt: new Date().toISOString(),
              },
              dirty: true,
            }
          : {},
      ),
    deletePage: (id) => {
      const { project } = get();
      if (!project || project.pages.length <= 1) {
        get().setStatus("A project must keep at least one page.", "error");
        return;
      }
      const pages = project.pages.filter((p) => p.id !== id);
      set({
        project: {
          ...project,
          pages,
          homepageId: project.homepageId === id ? pages[0]!.id : project.homepageId,
          updatedAt: new Date().toISOString(),
        },
        activePageId: get().activePageId === id ? pages[0]!.id : get().activePageId,
        selectedIds: [],
        dirty: true,
      });
    },
    setPageMeta: (id, patch) =>
      set((s) =>
        s.project
          ? {
              project: {
                ...s.project,
                pages: s.project.pages.map((p) => (p.id === id ? { ...p, meta: { ...p.meta, ...patch } } : p)),
                updatedAt: new Date().toISOString(),
              },
              dirty: true,
            }
          : {},
      ),
    setPageCss: (id, css) =>
      set((s) =>
        s.project
          ? {
              project: {
                ...s.project,
                pages: s.project.pages.map((p) => (p.id === id ? { ...p, css } : p)),
                updatedAt: new Date().toISOString(),
              },
              dirty: true,
            }
          : {},
      ),
    setPageJs: (id, js) =>
      set((s) =>
        s.project
          ? {
              project: {
                ...s.project,
                pages: s.project.pages.map((p) => (p.id === id ? { ...p, js } : p)),
                updatedAt: new Date().toISOString(),
              },
              dirty: true,
            }
          : {},
      ),
    setGlobalCss: (css) =>
      set((s) => (s.project ? { project: { ...s.project, globalCss: css, updatedAt: new Date().toISOString() }, dirty: true } : {})),
    setGlobalJs: (js) =>
      set((s) => (s.project ? { project: { ...s.project, globalJs: js, updatedAt: new Date().toISOString() }, dirty: true } : {})),
    setHomepage: (id) =>
      set((s) => (s.project ? { project: { ...s.project, homepageId: id, updatedAt: new Date().toISOString() }, dirty: true } : {})),
    togglePageHidden: (id) =>
      set((s) =>
        s.project
          ? {
              project: {
                ...s.project,
                pages: s.project.pages.map((p) => (p.id === id ? { ...p, hidden: !p.hidden } : p)),
                updatedAt: new Date().toISOString(),
              },
              dirty: true,
            }
          : {},
      ),

    // ---------------- selection ----------------
    select: (ids, mode = "replace") =>
      set((s) => {
        if (mode === "toggle") {
          const next = new Set(s.selectedIds);
          for (const id of ids) {
            if (next.has(id)) next.delete(id);
            else next.add(id);
          }
          return { selectedIds: [...next] };
        }
        return { selectedIds: ids };
      }),
    selectParent: () => {
      const { selectedIds } = get();
      const page = get().activePage();
      if (!page || selectedIds.length === 0) return;
      const parent = findParent(page.root, selectedIds[0]!);
      if (parent && parent.tag !== "body") set({ selectedIds: [parent.id] });
    },
    clearSelection: () => set({ selectedIds: [] }),

    // ---------------- document mutations ----------------
    insertHtml: (html, parentId, position) => {
      const page = get().activePage();
      if (!page) return;
      const { nodes } = parseFragment(html);
      if (nodes.length === 0) return;
      const targetId = parentId ?? defaultInsertParent(page.root, get().selectedIds);
      // Modelo de contenido: rechazar inserciones que produzcan HTML inválido
      // (p. ej. un <div> dentro de <p> o junto a un <li> de una lista) con un
      // mensaje claro, en lugar de crear estructura corrupta en silencio.
      const parent = findById(page.root, targetId);
      if (parent) {
        for (const node of nodes) {
          const violation = canDropInto(parent, node);
          if (violation) {
            get().setStatus(violation, "error");
            return;
          }
        }
      }
      mutatePage(`Insert ${nodes[0]?.tag ?? "element"}`, (root) => {
        let next = root;
        let pos = position ?? { kind: "append" as const };
        for (const node of nodes) {
          next = insertNode(next, targetId, node, pos);
          pos = { kind: "append" };
        }
        return next;
      });
      set({ selectedIds: nodes.length === 1 ? [nodes[0]!.id] : nodes.map((n) => n.id) });
    },

    insertLibraryComponent: (componentId, parentId, position) => {
      const component = BUILTIN_COMPONENTS.find((c) => c.id === componentId);
      if (!component) return;
      get().insertHtml(component.html, parentId, position);
    },

    insertAtDrop: (componentId, target) => {
      get().insertLibraryComponent(componentId, target.parentId, target.position);
    },

    deleteSelected: () => {
      const { selectedIds } = get();
      const page = get().activePage();
      if (!page || selectedIds.length === 0) return;
      const node = findById(page.root, selectedIds[0]!);
      if (node?.locked) {
        get().setStatus("Element is locked and cannot be deleted.", "error");
        return;
      }
      mutatePage("Delete", (root) => removeNodes(root, selectedIds));
      set({ selectedIds: [] });
    },

    duplicateSelected: () => {
      const { selectedIds } = get();
      const page = get().activePage();
      if (!page || selectedIds.length === 0) return;
      mutatePage("Duplicate", (root) => duplicateNodes(root, selectedIds).root);
    },

    wrapSelection: (tag) => {
      const { selectedIds } = get();
      if (selectedIds.length === 0) return;
      mutatePage("Wrap", (root) => wrapNodes(root, selectedIds, tag));
    },

    unwrapSelection: () => {
      const { selectedIds } = get();
      if (selectedIds.length === 0) return;
      mutatePage("Unwrap", (root) => {
        const next = cloneNode(root, true);
        const node = findById(next, selectedIds[0]!);
        if (!node) return next;
        // find parent, replace node with its children
        const parent = findParent(next, node.id);
        if (!parent) return next;
        const idx = parent.children.findIndex((c) => c.id === node.id);
        parent.children.splice(idx, 1, ...node.children);
        set({ selectedIds: node.children.map((c) => c.id) });
        return next;
      });
    },

    moveSelected: (parentId, position) => {
      const { selectedIds } = get();
      if (selectedIds.length === 0) return;
      const page = get().activePage();
      const node = page ? findById(page.root, selectedIds[0]!) : null;
      const target = page ? findById(page.root, parentId) : null;
      if (!node || !target) return;
      const violation = nestingViolation(target.tag, node.tag);
      if (violation) {
        get().setStatus(violation, "error");
        return;
      }
      mutatePage("Move", (root) => moveNode(root, selectedIds[0]!, parentId, position));
    },

    moveNodeTo: (nodeId, targetParentId, position) => {
      const page = get().activePage();
      if (!page) return;
      const node = findById(page.root, nodeId);
      const target = findById(page.root, targetParentId);
      if (!node || !target) {
        return;
      }
      const violation = canDropInto(target, node);
      if (violation) {
        get().setStatus(violation, "error");
        return;
      }
      mutatePage("Move", (root) => moveNode(root, nodeId, targetParentId, position));
    },
    moveSibling: (id, direction) => {
      const page = get().activePage();
      if (!page) return;
      const parent = findParent(page.root, id);
      if (!parent) return;
      // The IR preserves whitespace text nodes; reorder among ELEMENT siblings
      // so the arrows always change the visible order.
      const elements = parent.children.filter(isElementNode);
      const idx = elements.findIndex((c) => c.id === id);
      if (idx === -1) return;
      const targetIdx = direction === "up" ? idx - 1 : idx + 1;
      if (targetIdx < 0 || targetIdx >= elements.length) return; // at the edge
      const ref = elements[targetIdx]!;
      mutatePage(
        direction === "up" ? "Move up" : "Move down",
        (root) => reorderSibling(root, id, ref.id, direction === "up" ? "before" : "after"),
      );
    },
    reorderSelected: (refId, place) => {
      const { selectedIds } = get();
      if (selectedIds.length === 0) return;
      mutatePage("Reorder", (root) => reorderSibling(root, selectedIds[0]!, refId, place));
    },

    copySelection: () => {
      const { selectedIds } = get();
      const page = get().activePage();
      if (!page || selectedIds.length === 0) return;
      const nodes = selectedIds.map((id) => findById(page.root, id)).filter((n): n is EditorNode => !!n);
      set({ clipboard: nodes.map((n) => cloneNode(n)) });
      get().setStatus(`Copied ${nodes.length} element${nodes.length > 1 ? "s" : ""}`, "info");
    },

    paste: (parentId) => {
      const { clipboard } = get();
      const page = get().activePage();
      if (!page || clipboard.length === 0) return;
      const targetId = parentId ?? defaultInsertParent(page.root, get().selectedIds);
      // Modelo de contenido: el portapapeles puede contener estructuras que no
      // caben en el destino elegido (p. ej. una tabla dentro de <p>).
      const pasteParent = findById(page.root, targetId);
      if (pasteParent) {
        for (const node of clipboard) {
          const violation = canDropInto(pasteParent, node);
          if (violation) {
            get().setStatus(`Cannot paste here: ${violation}`, "error");
            return;
          }
        }
      }
      const clones = clipboard.map((n) => cloneNode(n));
      mutatePage("Paste", (root) => {
        let next = root;
        for (const clone of clones) next = insertNode(next, targetId, clone, { kind: "append" });
        return next;
      });
      set({ selectedIds: clones.map((c) => c.id) });
    },

    // ---------------- property edits ----------------
    applyUtility: (specId, side, value, variants) => {
      const spec = SPECS_BY_ID[specId];
      const { activeVariants, selectedIds } = get();
      const page = get().activePage();
      if (!spec || !page) return;
      const targetVariants = variants ?? activeVariants;
      const targets = selectedIds.length > 0 ? selectedIds : [];
      for (const id of targets) {
        const node = findById(page.root, id);
        if (!node || !isElementNode(node)) continue;
        const nextClasses = writeProperty(node.classes, spec, { variants: targetVariants, side, value });
        if (nextClasses.join(" ") !== node.classes.join(" ")) {
          mutateNode(id, `${spec.label} ${value ?? "—"}`, (n) => {
            n.classes = nextClasses;
          });
        }
      }
      if (targets.length === 0) {
        get().setStatus("Select an element on the canvas first.", "info");
      }
    },

    setAttr: (name, value) => {
      const { selectedIds } = get();
      const page = get().activePage();
      if (!page || selectedIds.length !== 1) return;
      mutateNode(selectedIds[0]!, `Set ${name}`, (node) => {
        if (value === null || value === "") delete node.attrs[name];
        else node.attrs[name] = value;
      });
    },

    setTextOf: (id, text) => {
      mutateNode(id, "Edit text", (node) => {
        // Replace the first text child (or set the node's own text).
        const textChild = node.children.find((c) => c.tag === "#text");
        if (textChild) textChild.attrs["value"] = text;
        else node.children = [{ id: nid(), tag: "#text", attrs: { value: text }, classes: [], children: [] }, ...node.children];
      });
    },

    setClassesOf: (id, classes) => {
      mutateNode(id, "Edit classes", (node) => {
        node.classes = classes;
      });
    },
    setLabel: (id, label) => {
      mutateNode(id, "Set label", (node) => {
        node.label = label === "" ? undefined : label;
      });
    },

    applyAnimation: (nodeId, config) => {
      const project = get().project;
      const page = get().activePage();
      if (!project || !page) return;
      const node = findById(page.root, nodeId);
      if (!node || !isElementNode(node)) return;
      if (!ANIMATION_PRESETS.some((p) => p.id === config.presetId)) {
        get().setStatus("Unknown animation preset.", "error");
        return;
      }
      // The animation honors the active variant chips (breakpoint + state),
      // combined with the trigger's own variant: e.g. md chip + hover trigger
      // produces `md:hover:animate-[...]`.
      const triggerVariant = config.trigger === "hover" ? "hover" : config.trigger === "focus" ? "focus" : "";
      const chipVariants = get().activeVariants.filter((v) => v !== triggerVariant);
      // Drop empty strings: they would render as stray ":animate-…" prefixes.
      const allVariants = canonicalVariantOrder(
        [...chipVariants, triggerVariant].filter((v) => v !== ""),
      );
      // Replace existing animate-* classes for this exact variant set; keep
      // classes for OTHER variants (e.g. md:hover: and hover: can coexist).
      const filtered = node.classes.filter((c) => {
        const parsed = parseClass(c);
        const variantKey = canonicalVariantOrder(parsed.variants).join(":");
        return !(
          variantKey === allVariants.join(":") &&
          (parsed.base === "animate-none" || parsed.base.startsWith("animate-["))
        );
      });
      mutateNode(nodeId, "Apply animation", (n) => {
        delete n.attrs["data-tw-scroll-anim"];
        if (config.trigger === "scroll") {
          // Scroll triggers are data attributes resolved by a runtime script.
          n.classes = filtered;
          n.attrs["data-tw-scroll-anim"] = encodeAnimation(config);
        } else {
          const base = `animate-[${encodeAnimation(config)}]`;
          n.classes = [...filtered, formatClass(allVariants, base)];
        }
      });
      // Ensure the keyframes exist in the project's managed CSS block.
      const used = new Set<string>([config.presetId]);
      for (const p of project.pages) {
        walkTree(p.root, (n) => {
          if (!isElementNode(n)) return;
          for (const id of extractPresetIds(n.classes)) used.add(id);
          const encoded = n.attrs["data-tw-scroll-anim"];
          const presetId = encoded?.split("_")[0];
          if (presetId) used.add(presetId);
        });
      }
      const nextGlobalCss = ensureKeyframes(project.globalCss, [...used]);
      if (nextGlobalCss !== project.globalCss) {
        set({
          project: { ...get().project!, globalCss: nextGlobalCss, updatedAt: new Date().toISOString() },
          dirty: true,
        });
      }
    },

    removeAnimation: (nodeId) => {
      const page = get().activePage();
      if (!page) return;
      const node = findById(page.root, nodeId);
      if (!node || !isElementNode(node)) return;
      const filtered = node.classes.filter(
        (c) => parseClass(c).base !== "animate-none" && !parseClass(c).base.startsWith("animate-["),
      );
      if (filtered.length === node.classes.length && !node.attrs["data-tw-scroll-anim"]) return;
      mutateNode(nodeId, "Remove animation", (n) => {
        n.classes = filtered;
        delete n.attrs["data-tw-scroll-anim"];
      });
      // Prune keyframes that are no longer referenced anywhere.
      const project = get().project;
      if (!project) return;
      const used = new Set<string>();
      for (const p of project.pages) {
        walkTree(p.root, (n) => {
          if (!isElementNode(n)) return;
          for (const id of extractPresetIds(n.classes)) used.add(id);
          const encoded = n.attrs["data-tw-scroll-anim"];
          const presetId = encoded?.split("_")[0];
          if (presetId) used.add(presetId);
        });
      }
      const nextGlobalCss = ensureKeyframes(project.globalCss, [...used]);
      if (nextGlobalCss !== project.globalCss) {
        set({
          project: { ...project, globalCss: nextGlobalCss, updatedAt: new Date().toISOString() },
          dirty: true,
        });
      }
    },

    replayAnimation: (nodeId) => {
      // Re-trigger the animation: load/hover animations re-apply their
      // animate-[…] class; scroll animations replay their data attribute.
      const page = get().activePage();
      if (!page) return;
      const node = findById(page.root, nodeId);
      if (!node || !isElementNode(node)) return;
      const hasClass = node.classes.some((c) => parseClass(c).base.startsWith("animate-["));
      const hasScroll = typeof node.attrs["data-tw-scroll-anim"] === "string";
      if (!hasClass && !hasScroll) {
        get().setStatus("This element has no animation to replay.", "info");
        return;
      }
      postCanvasCommand({ type: hasScroll ? "replayScrollAnimation" : "replayAnimation", id: nodeId });
    },

    addSpacingToken: (name, value) =>
      set((s) => {
        if (!s.project || !/^[a-z0-9-]+$/i.test(name)) return {};
        const list = s.project.settings.themeSpacing.filter((t) => t.name !== name);
        return {
          project: {
            ...s.project,
            settings: { ...s.project.settings, themeSpacing: [...list, { name, value }] },
            updatedAt: new Date().toISOString(),
          },
          dirty: true,
        };
      }),
    removeSpacingToken: (name) =>
      set((s) => {
        if (!s.project) return {};
        return {
          project: {
            ...s.project,
            settings: {
              ...s.project.settings,
              themeSpacing: s.project.settings.themeSpacing.filter((t) => t.name !== name),
            },
            updatedAt: new Date().toISOString(),
          },
          dirty: true,
        };
      }),
    addVarToken: (name, value) =>
      set((s) => {
        if (!s.project || !/^[a-z0-9-]+$/i.test(name)) return {};
        const list = s.project.settings.themeVars.filter((t) => t.name !== name);
        return {
          project: {
            ...s.project,
            settings: { ...s.project.settings, themeVars: [...list, { name, value }] },
            updatedAt: new Date().toISOString(),
          },
          dirty: true,
        };
      }),
    removeVarToken: (name) =>
      set((s) => {
        if (!s.project) return {};
        return {
          project: {
            ...s.project,
            settings: {
              ...s.project.settings,
              themeVars: s.project.settings.themeVars.filter((t) => t.name !== name),
            },
            updatedAt: new Date().toISOString(),
          },
          dirty: true,
        };
      }),

    adjustSpacing: (id, prop, side, value) => {
      const page = get().activePage();
      if (!page) return;
      const node = findById(page.root, id);
      if (!node || !isElementNode(node)) return;
      const spec = SPECS_BY_ID[prop]!;
      const classes = writeProperty(node.classes, spec, { variants: [], side, value });
      mutateNode(
        id,
        `${prop === "padding" ? "Padding" : "Margin"} ${side}`,
        (n) => {
          n.classes = classes;
        },
        `spacing-${id}-${prop}-${side}`,
      );
    },
    setBackgroundImage: (nodeId, value) => {
      const page = get().activePage();
      if (!page) return;
      const node = findById(page.root, nodeId);
      if (!node || !isElementNode(node)) return;
      // Cálculo fuera de la transacción: si hay efecto activo la imagen debe
      // recolocarse en la capa ::before, no como clase plana.
      const next = setBackgroundImageToken(node.classes, value);
      if (next.join(" ") === node.classes.join(" ")) return;
      mutateNode(nodeId, value ? "Set background image" : "Remove background image", (n) => {
        n.classes = next;
      });
    },
    setBackgroundEffect: (nodeId, effect) => {
      const page = get().activePage();
      if (!page) return;
      const node = findById(page.root, nodeId);
      if (!node || !isElementNode(node)) return;
      const next = applyBackgroundEffect(node.classes, effect);
      if (next.join(" ") === node.classes.join(" ")) return;
      mutateNode(nodeId, effect ? "Apply background effect" : "Remove background effect", (n) => {
        n.classes = next;
      });
    },

    resizeElement: (id, widthPx, heightPx) => {
      const page = get().activePage();
      if (!page) return;
      const node = findById(page.root, id);
      if (!node || !isElementNode(node)) return;
      // Compute the target classes from the CURRENT node, then write them
      // onto the tree copy inside the history transaction (coalesced while
      // the resize drag continues).
      let classes = node.classes;
      const setSide = (specId: "width" | "height", value: string): void => {
        const spec = SPECS_BY_ID[specId]!;
        classes = writeProperty(classes, spec, { variants: [], side: "all", value });
      };
      if (widthPx !== null) setSide("width", `${Math.round(widthPx)}px`);
      if (heightPx !== null) setSide("height", `${Math.round(heightPx)}px`);
      if (classes.join(" ") === node.classes.join(" ")) return; // no-op
      mutateNode(id, "Resize", (n) => {
        n.classes = classes;
      }, `resize-${id}`);
    },
    toggleLock: (id) => {
      mutateNode(id, "Toggle lock", (node) => {
        node.locked = !node.locked;
      });
    },

    applyPageHtml: (html) => {
      const { project, activePageId, componentDraft } = get();
      // Editor de componentes: el código edita el borrador de la definición.
      if (componentDraft) {
        const parsed = parseHtml(html);
        const history = getDraftHistory();
        history.begin("Edit component HTML");
        set({ componentDraft: { ...componentDraft, root: parsed.root } });
        history.commit();
        return true;
      }
      const page = get().activePage();
      if (!project || !page) return false;
      const parsed = parseHtml(html);
      if (parsed.warnings.length > 0) {
        get().setStatus(
          `HTML was recovered by the parser: ${parsed.warnings[0]}`,
          "error",
        );
      }
      const history = getHistory();
      history.begin("Edit HTML source");
      set({
        project: {
          ...project,
          updatedAt: new Date().toISOString(),
          pages: project.pages.map((p) =>
            p.id === (activePageId ?? page.id)
              ? { ...p, root: parsed.root, headExtras: parsed.headExtras, meta: { ...p.meta, title: parsed.title || p.meta.title } }
              : p,
          ),
        },
        dirty: true,
      });
      history.commit();
      return true;
    },

    // ---------------- components ----------------
    createComponentFromSelection: (name) => {
      const { project, selectedIds } = get();
      const page = get().activePage();
      if (!project || !page || selectedIds.length === 0) return null;
      const nodes = selectedIds
        .map((id) => findById(page.root, id))
        .filter((n): n is EditorNode => !!n && isElementNode(n));
      if (nodes.length === 0) return null;

      // The instance root: the selected node itself, or a wrapper that now
      // holds the selected nodes.
      let instanceRoot: EditorNode;
      if (nodes.length === 1) {
        instanceRoot = nodes[0]!;
      } else {
        instanceRoot = {
          id: nid(),
          tag: "div",
          attrs: {},
          classes: [],
          children: [],
        };
      }

      // The definition template mirrors the instance (same node ids), so
      // prop target ids resolve on both template and instances.
      const def: ComponentDef = {
        id: nid("comp"),
        name,
        root: cloneNode(instanceRoot, true),
        props: [],
        createdAt: new Date().toISOString(),
      };

      // Auto-create text props for leaf text holders (max 6).
      let propCount = 0;
      walkTree(def.root, (node) => {
        if (propCount >= 6) return;
        if (node.tag === "#text" && (node.attrs["value"] ?? "").trim()) {
          const parent = findParent(def.root, node.id);
          if (!parent || !isElementNode(parent)) return;
          const prop: ComponentPropDef = {
            id: nid("prop"),
            name: `${parent.tag} text`,
            type: "text",
            targetNodeId: parent.id,
            defaultValue: node.attrs["value"] ?? "",
          };
          def.props.push(prop);
          propCount += 1;
        }
      });

      const propsJson = JSON.stringify(
        Object.fromEntries(def.props.map((p) => [p.id, p.defaultValue])),
      );

      const history = getHistory();
      history.begin("Create component");
      // Replace the selection with the linked instance in the page.
      const nextRoot = cloneNode(page.root, true);
      if (nodes.length === 1) {
        const target = findById(nextRoot, instanceRoot.id);
        if (target) {
          target.componentInstanceId = def.id;
          target.attrs["data-twprops"] = propsJson;
        }
      } else {
        const parent = findParent(nextRoot, nodes[0]!.id);
        if (parent) {
          const idx = Math.min(
            ...nodes.map((n) => parent.children.findIndex((c) => c.id === n.id)),
          );
          const idSet = new Set(nodes.map((n) => n.id));
          const moved = parent.children.filter((c) => idSet.has(c.id));
          parent.children = parent.children.filter((c) => !idSet.has(c.id));
          instanceRoot.children = moved;
          instanceRoot.componentInstanceId = def.id;
          instanceRoot.attrs["data-twprops"] = propsJson;
          parent.children.splice(Math.max(0, idx), 0, instanceRoot);
        }
      }

      set({
        project: {
          ...project,
          pages: project.pages.map((p) => (p.id === page.id ? { ...p, root: nextRoot } : p)),
          components: [...project.components, def],
          updatedAt: new Date().toISOString(),
        },
        selectedIds: [instanceRoot.id],
        dirty: true,
      });
      history.commit();
      get().setStatus(`Component “${name}” created. The selection is now its first instance.`, "success");
      return def;
    },

    startComponentEdit: (defId) => {
      const { project } = get();
      if (!project) return;
      const def = project.components.find((c) => c.id === defId);
      if (!def) return;
      resetDraftHistory();
      // El borrador es un documento completo (body) que contiene la definición
      // como único hijo: así el lienzo, el inspector, el outline y el editor de
      // código funcionan sin cambios, y al guardar se extrae el elemento raíz.
      const bodyRoot: EditorNode = {
        id: `component-body:${def.id}`,
        tag: "body",
        attrs: {},
        classes: [],
        children: [cloneNode(def.root)],
      };
      set({
        componentDraft: { defId, root: bodyRoot },
        selectedIds: [],
        statusMessage: {
          text: `Editing component “${def.name}”. Save to keep the changes.`,
          kind: "info",
          at: Date.now(),
        },
      });
    },
    saveComponentEdit: () => {
      const { project, componentDraft } = get();
      if (!project || !componentDraft) return;
      const def = project.components.find((c) => c.id === componentDraft.defId);
      if (!def) return;
      // La definición es un único elemento raíz: se extrae el primer elemento
      // del documento borrador (el cuerpo actúa como escenario de edición).
      const roots = componentDraft.root.children.filter(isElementNode);
      if (roots.length === 0) {
        get().setStatus(
          "The component needs at least one root element to save.",
          "error",
        );
        return;
      }
      const newRoot = roots[0]!;
      const history = getHistory();
      history.begin(`Edit component ${def.name}`);
      set({
        project: {
          ...project,
          components: project.components.map((c) =>
            c.id === def.id ? { ...c, root: newRoot } : c,
          ),
          updatedAt: new Date().toISOString(),
        },
        componentDraft: null,
        dirty: true,
      });
      history.commit();
      get().setStatus(
        `Saved “${def.name}”. Use “Update instances” to propagate to existing instances.`,
        "success",
      );
    },
    closeComponentEdit: () => {
      set({ componentDraft: null, selectedIds: [] });
      get().setStatus("Component editor closed without saving.", "info");
    },
    insertComponentInstance: (defId, parentId) => {
      const { project } = get();
      const page = get().activePage();
      if (!project || !page) return;
      const def = project.components.find((c) => c.id === defId);
      if (!def) return;
      const instance = cloneNode(def.root);
      instance.componentInstanceId = defId;
      // Apply default prop values.
      const props: Record<string, string> = {};
      for (const prop of def.props) {
        props[prop.id] = prop.defaultValue;
        const target = findById(instance, prop.targetNodeId);
        if (!target) continue;
        if (prop.type === "text") {
          const textChild = target.children.find((c) => c.tag === "#text");
          if (textChild) textChild.attrs["value"] = prop.defaultValue;
        } else if (prop.type === "image") {
          target.attrs[prop.imageAttr ?? "src"] = prop.defaultValue;
        }
      }
      instance.attrs["data-twprops"] = JSON.stringify(props);
      const targetId = parentId ?? defaultInsertParent(page.root, get().selectedIds);
      // Modelo de contenido: la definición del componente puede tener una raíz
      // que no quepa en el destino (p. ej. una tabla dentro de <p>).
      const insertParent = findById(page.root, targetId);
      if (insertParent) {
        const violation = canDropInto(insertParent, instance);
        if (violation) {
          get().setStatus(`Cannot insert here: ${violation}`, "error");
          return;
        }
      }
      mutatePage(`Insert ${def.name}`, (root) => insertNode(root, targetId, instance, { kind: "append" }));
      set({ selectedIds: [instance.id] });
    },

    renameComponent: (defId, name) =>
      set((s) =>
        s.project
          ? {
              project: {
                ...s.project,
                components: s.project.components.map((c) => (c.id === defId ? { ...c, name } : c)),
                updatedAt: new Date().toISOString(),
              },
              dirty: true,
            }
          : {},
      ),

    deleteComponent: (defId) =>
      set((s) =>
        s.project
          ? {
              project: {
                ...s.project,
                components: s.project.components.filter((c) => c.id !== defId),
                updatedAt: new Date().toISOString(),
              },
              dirty: true,
            }
          : {},
      ),

    syncComponentInstances: (defId) => {
      const { project } = get();
      if (!project) return;
      const def = project.components.find((c) => c.id === defId);
      if (!def) return;
      let updated = 0;
      const history = getHistory();
      history.begin(`Update ${def.name} instances`);
      const pages = project.pages.map((page) => {
        const root = cloneNode(page.root, true);
        walkTree(root, (node) => {
          if (node.componentInstanceId !== defId) return;
          // Prop values guardados en la instancia (para props declaradas).
          let props: Record<string, string> = {};
          try {
            props = JSON.parse(node.attrs["data-twprops"] ?? "{}") as Record<string, string>;
          } catch {
            props = {};
          }
          // Estructura y estilo de la definición; CONTENIDO (textos e
          // imágenes) de la instancia: cambia el estilo en todas partes sin
          // pisar lo que el usuario haya escrito en cada una.
          const fresh = mergeInstanceContent(def.root, node);
          fresh.componentInstanceId = defId;
          // Props: los valores PERSONALIZADOS en la instancia mandan; los no
          // personalizados adoptan el valor ACTUAL de la definición, para que
          // «Update instances» propague también los textos que el usuario no
          // haya tocado (una instancia recién insertada muestra el texto viejo
          // hasta que se personaliza).
          for (const prop of def.props) {
            const stored = props[prop.id];
            const defTarget = findById(def.root, prop.targetNodeId);
            const freshTarget = findById(fresh, prop.targetNodeId);
            const instanceTarget = resolveInstanceNode(def.root, node, prop.targetNodeId);
            if (!defTarget || !freshTarget) continue;
            if (prop.type === "text") {
              const defText = defTarget.children.find((c) => c.tag === "#text")?.attrs["value"] ?? null;
              const instanceText =
                instanceTarget?.children.find((c) => c.tag === "#text")?.attrs["value"] ?? null;
              const customized = stored !== undefined && instanceText !== stored;
              if (!customized && defText !== null) {
                const textChild = freshTarget.children.find((c) => c.tag === "#text");
                if (textChild) textChild.attrs["value"] = defText;
                else {
                  freshTarget.children.unshift({
                    id: nid(),
                    tag: "#text",
                    attrs: { value: defText },
                    classes: [],
                    children: [],
                  });
                }
              }
            } else {
              const defSrc = defTarget.attrs[prop.imageAttr ?? "src"];
              const instanceSrc = instanceTarget?.attrs[prop.imageAttr ?? "src"];
              const customized = stored !== undefined && instanceSrc !== stored;
              if (!customized && defSrc !== undefined) {
                freshTarget.attrs[prop.imageAttr ?? "src"] = defSrc;
              }
            }
          }
          fresh.attrs["data-twprops"] = JSON.stringify(props);
          fresh.id = node.id; // keep identity stable
          // Replace in parent.
          const parent = findParent(root, node.id);
          if (parent) {
            const idx = parent.children.findIndex((c) => c.id === node.id);
            parent.children[idx] = fresh;
          } else if (root.id === node.id) {
            root.children = fresh.children;
            root.tag = fresh.tag;
            root.attrs = fresh.attrs;
            root.classes = fresh.classes;
          }
          updated += 1;
        });
        return root === page.root ? page : { ...page, root };
      });
      set({
        project: { ...project, pages, updatedAt: new Date().toISOString() },
        dirty: true,
      });
      history.commit();
      get().setStatus(
        `Updated ${updated} instance${updated === 1 ? "" : "s"} of ${def.name} (styles propagated; content preserved).`,
        "success",
      );
    },

    setComponentPropValue: (instanceId, propId, value) => {
      const { project } = get();
      const page = get().activePage();
      if (!project || !page) return;
      const instance = findById(page.root, instanceId);
      if (!instance?.componentInstanceId) return;
      const compDef = project.components.find((c) => c.id === instance.componentInstanceId);
      if (!compDef) return;
      const prop = compDef.props.find((p) => p.id === propId);
      if (!prop) return;
      let props: Record<string, string> = {};
      try {
        props = JSON.parse(instance.attrs["data-twprops"] ?? "{}") as Record<string, string>;
      } catch {
        props = {};
      }
      // El nodo destino del prop en la INSTANCIA se resuelve por posición: las
      // instancias se clonan con ids nuevos, así que targetNodeId (de la
      // definición) no resuelve directamente. Sin eso, editar un prop solo
      // funcionaba en la primera instancia.
      mutateNode(instanceId, `Set ${prop.name}`, (node) => {
        node.attrs["data-twprops"] = JSON.stringify(props);
        // Resolvemos contra `node` (el clon que se guarda), no contra el
        // árbol original: mutar el original no tendría efecto.
        const target = resolveInstanceNode(compDef.root, node, prop.targetNodeId);
        if (target) {
          if (prop.type === "text") {
            const textChild = target.children.find((c) => c.tag === "#text");
            if (textChild) textChild.attrs["value"] = value;
          } else {
            target.attrs[prop.imageAttr ?? "src"] = value;
          }
        }
      });
    },

    detachInstance: (instanceId) => {
      mutateNode(instanceId, "Detach component", (node) => {
        delete node.componentInstanceId;
        delete node.attrs["data-twprops"];
      });
      get().setStatus("Instance detached — it is now a regular element.", "info");
    },

    exportComponentFile: async (defIds) => {
      const { project } = get();
      if (!project) return;
      const defs = project.components.filter((c) => defIds.includes(c.id));
      if (defs.length === 0) return;
      const { save } = await import("@tauri-apps/plugin-dialog");
      const target = await save({
        title: "Export components",
        defaultPath: `${project.name}-components.twcomp`,
        filters: [{ name: "Tailwind Studio components", extensions: ["twcomp"] }],
      });
      if (!target) return;
      await invoke("write_text_file", { path: target, contents: serializeComponentFile(defs) });
      get().setStatus(`Exported ${defs.length} component(s).`, "success");
    },

    importComponentFile: async () => {
      const { project } = get();
      if (!project) return;
      const { open: openFile } = await import("@tauri-apps/plugin-dialog");
      const picked = await openFile({
        title: "Import components",
        filters: [{ name: "Tailwind Studio components", extensions: ["twcomp"] }],
      });
      if (typeof picked !== "string") return;
      const text = await invoke<string>("read_text_file", { path: picked });
      const { components, errors } = parseComponentFile(text);
      if (components.length === 0) {
        get().setStatus(`Import failed: ${errors.join(" ")}`, "error");
        return;
      }
      const merged = [...project.components];
      let renamed = 0;
      for (const incoming of components) {
        let name = incoming.name;
        while (merged.some((m) => m.name === name)) {
          name = `${name} copy`;
          renamed += 1;
        }
        merged.push({
          ...incoming,
          id: nid("comp"),
          root: cloneNode(incoming.root, false),
          name,
        });
      }
      set({
        project: { ...project, components: merged, updatedAt: new Date().toISOString() },
        dirty: true,
      });
      get().setStatus(
        `Imported ${components.length} component(s)${renamed > 0 ? ` (${renamed} renamed)` : ""}.` +
          (errors.length ? ` ${errors.join(" ")}` : ""),
        errors.length ? "error" : "success",
      );
    },

    runFindReplace: (opts) => {
      const { project } = get();
      if (!project) return { replaced: 0 };
      const pageId = opts.pageId ?? get().activePageId;
      const { project: next, result } = findReplaceInProject(project, { ...opts, pageId: pageId ?? null });
      const history = getHistory();
      history.begin("Find & replace");
      set({ project: next, dirty: true });
      history.commit();
      return { replaced: result.replacements };
    },

    // ---------------- assets ----------------
    importAssets: async (paths) => {
      const { project, projectDir } = get();
      if (!project || !projectDir) {
        get().setStatus("Save the project before importing assets.", "error");
        return;
      }
      let added = 0;
      const newAssets = [...project.assets];
      for (const path of paths) {
        try {
          const name = await invoke<string>("import_asset", { srcPath: path, destDir: `${projectDir}/assets` });
          if (project.assets.some((a) => a.name === name)) continue;
          newAssets.push({ id: nid("asset"), name, kind: kindFor(name) });
          added += 1;
        } catch (err) {
          get().setStatus(`Could not import ${path.split("/").pop()}: ${String(err)}`, "error");
        }
      }
      if (added > 0) {
        set({ project: { ...project, assets: newAssets, updatedAt: new Date().toISOString() }, dirty: true });
        get().setStatus(`Imported ${added} asset${added > 1 ? "s" : ""}.`, "success");
      }
    },

    deleteAsset: async (name) => {
      const { project, projectDir } = get();
      if (!project || !projectDir) return;
      // Warn when the asset is still referenced.
      let refs = 0;
      for (const page of project.pages) {
        walkTree(page.root, (node) => {
          for (const v of Object.values(node.attrs)) {
            if (v.includes(name)) refs += 1;
          }
        });
      }
      if (refs > 0) {
        get().setStatus(
          `“${name}” is referenced ${refs}× in the project. Remove references before deleting.`,
          "error",
        );
        return;
      }
      await invoke("delete_asset", { projectDir, fileName: name }).catch(() => {});
      set({
        project: { ...project, assets: project.assets.filter((a) => a.name !== name), updatedAt: new Date().toISOString() },
        dirty: true,
      });
    },

    renameAsset: async (oldName, newName) => {
      const { project, projectDir } = get();
      if (!project || !projectDir) return false;
      let clean = newName.trim().replace(/[^\w.\-]/g, "-");
      // Reject traversal-ish or hidden names outright.
      if (/^\.|\.\./.test(clean)) clean = clean.replace(/\.+/g, "");
      if (clean === "" || clean === oldName) return false;
      if (project.assets.some((a) => a.name === clean)) {
        get().setStatus(`An asset named "${clean}" already exists.`, "error");
        return false;
      }
      const ok = await rename(projectDir, oldName, clean);
      if (!ok) {
        get().setStatus(`Could not rename ${oldName}.`, "error");
        return false;
      }
      // Rewrite known references across all pages and CSS.
      const history = getHistory();
      history.begin("Rename asset");
      const esc = escapeRegExp(oldName);
      const re = new RegExp(esc, "g");
      const pages = project.pages.map((page) => {
        const root = cloneNode(page.root, true);
        walkTree(root, (node) => {
          for (const attrName of ["src", "href", "poster", "srcset"]) {
            const value = node.attrs[attrName];
            if (value && value.includes(oldName)) {
              node.attrs[attrName] = value.replace(re, clean);
            }
          }
        });
        const css = page.css.includes(oldName) ? page.css.replace(re, clean) : page.css;
        return root === page.root && css === page.css ? page : { ...page, root, css };
      });
      const globalCss = project.globalCss.includes(oldName)
        ? project.globalCss.replace(re, clean)
        : project.globalCss;
      set({
        project: {
          ...project,
          pages,
          globalCss,
          assets: project.assets.map((a) => (a.name === oldName ? { ...a, name: clean } : a)),
          updatedAt: new Date().toISOString(),
        },
        dirty: true,
      });
      history.commit();
      // Invalidate the data-url cache for the renamed asset.
      invalidateAsset(projectDir, oldName);
      invalidateAsset(projectDir, clean);
      get().setStatus(`Renamed "${oldName}" to "${clean}" and updated ${project.pages.length} page(s).`, "success");
      return true;
    },

    setImageAsset: (nodeId, assetName) => {
      const page = get().activePage();
      const node = page ? findById(page.root, nodeId) : null;
      if (!node) return;
      mutateNode(nodeId, "Set image", (n) => {
        n.attrs["src"] = assetName;
        if (!n.attrs["alt"]) n.attrs["alt"] = "";
      });
    },

    // ---------------- settings ----------------
    addThemeColor: (name, value) =>
      set((s) => {
        if (!s.project) return {};
        const settings = s.project.settings;
        // Reemplazo in situ si el token ya existe (editar no debe moverlo al
        // final de la lista en cada tecla); si no, se añade.
        const themeColors = settings.themeColors.some((c) => c.name === name)
          ? settings.themeColors.map((c) => (c.name === name ? { ...c, value } : c))
          : [...settings.themeColors.filter((c) => c.name !== name), { name, value }];
        return {
          project: {
            ...s.project,
            settings: { ...settings, themeColors },
            updatedAt: new Date().toISOString(),
          },
          dirty: true,
        };
      }),
    removeThemeColor: (name) =>
      set((s) => {
        if (!s.project) return {};
        return {
          project: {
            ...s.project,
            settings: {
              ...s.project.settings,
              themeColors: s.project.settings.themeColors.filter((c) => c.name !== name),
            },
            updatedAt: new Date().toISOString(),
          },
          dirty: true,
        };
      }),
    addThemeFont: (name, value) =>
      set((s) => {
        if (!s.project) return {};
        const settings = s.project.settings;
        // Igual que los colores: reemplazo in situ, sin reordenar la lista.
        const themeFonts = settings.themeFonts.some((f) => f.name === name)
          ? settings.themeFonts.map((f) => (f.name === name ? { ...f, value } : f))
          : [...settings.themeFonts.filter((f) => f.name !== name), { name, value }];
        return {
          project: {
            ...s.project,
            settings: { ...settings, themeFonts },
            updatedAt: new Date().toISOString(),
          },
          dirty: true,
        };
      }),
    removeThemeFont: (name) =>
      set((s) => {
        if (!s.project) return {};
        return {
          project: {
            ...s.project,
            settings: {
              ...s.project.settings,
              themeFonts: s.project.settings.themeFonts.filter((f) => f.name !== name),
            },
            updatedAt: new Date().toISOString(),
          },
          dirty: true,
        };
      }),
    addGoogleFont: (family) =>
      set((s) => {
        if (!s.project || !family.trim()) return {};
        if (s.project.settings.googleFonts.includes(family)) return {};
        return {
          project: {
            ...s.project,
            settings: { ...s.project.settings, googleFonts: [...s.project.settings.googleFonts, family] },
            updatedAt: new Date().toISOString(),
          },
          dirty: true,
        };
      }),
    removeGoogleFont: (family) =>
      set((s) => {
        if (!s.project) return {};
        return {
          project: {
            ...s.project,
            settings: {
              ...s.project.settings,
              googleFonts: s.project.settings.googleFonts.filter((f) => f !== family),
            },
            updatedAt: new Date().toISOString(),
          },
          dirty: true,
        };
      }),
    addSafelistClass: (token) =>
      set((s) => {
        if (!s.project || !token.trim()) return {};
        return {
          project: {
            ...s.project,
            settings: { ...s.project.settings, safelist: [...s.project.settings.safelist, token] },
            updatedAt: new Date().toISOString(),
          },
          dirty: true,
        };
      }),
    removeSafelistClass: (token) =>
      set((s) => {
        if (!s.project) return {};
        return {
          project: {
            ...s.project,
            settings: {
              ...s.project.settings,
              safelist: s.project.settings.safelist.filter((t) => t !== token),
            },
            updatedAt: new Date().toISOString(),
          },
          dirty: true,
        };
      }),
    setInputCss: (css) =>
      set((s) => {
        if (!s.project) return {};
        return {
          project: {
            ...s.project,
            settings: { ...s.project.settings, inputCss: css },
            updatedAt: new Date().toISOString(),
          },
          dirty: true,
        };
      }),

    // ---------------- history ----------------
    undo: () => {
      const { project, componentDraft } = get();
      if (componentDraft) {
        const snapshot = getDraftHistory().undo({ root: componentDraft.root });
        if (!snapshot) return;
        set({ componentDraft: { ...componentDraft, root: structuredClone(snapshot.state.root) } });
        const page = get().activePage();
        if (page) {
          const valid = get().selectedIds.filter((id) => findById(page.root, id));
          set({ selectedIds: valid });
        }
        return;
      }
      if (!project) return;
      const history = getHistory();
      const snapshot = history.undo(project);
      if (!snapshot) return;
      set({ project: structuredClone(snapshot.state), dirty: true });
      // Keep selection valid if possible.
      const page = get().activePage();
      if (page) {
        const valid = get().selectedIds.filter((id) => findById(page.root, id));
        set({ selectedIds: valid });
      }
    },
    redo: () => {
      const { project, componentDraft } = get();
      if (componentDraft) {
        const snapshot = getDraftHistory().redo({ root: componentDraft.root });
        if (!snapshot) return;
        set({ componentDraft: { ...componentDraft, root: structuredClone(snapshot.state.root) } });
        return;
      }
      if (!project) return;
      const history = getHistory();
      const snapshot = history.redo(project);
      if (!snapshot) return;
      set({ project: structuredClone(snapshot.state), dirty: true });
    },
    canUndo: () => {
      const { project, componentDraft } = get();
      if (componentDraft) return getDraftHistory().canUndo;
      return project ? getHistory().canUndo : false;
    },
    canRedo: () => {
      const { project, componentDraft } = get();
      if (componentDraft) return getDraftHistory().canRedo;
      return project ? getHistory().canRedo : false;
    },

    // ---------------- import ----------------
    importHtml: (files) => {
      // Importar desde la pantalla de bienvenida debe FUNCIONAR sin proyecto
      // previo: se crea uno a partir del sitio importado.
      let project = get().project;
      if (!project) {
        project = createProject("Imported site");
      }
      const result = importHtmlFiles(files, project);
      // El nombre del proyecto sale de la portada importada (más útil que
      // «Imported site» cuando el HTML trae <title>).
      const homePage = result.pages.find((p) => p.fileName === "index.html") ?? result.pages[0];
      const named = homePage ? { ...project, name: homePage.name || project.name } : project;
      set({
        project: named,
        dirty: true,
        activePageId: named.homepageId,
        selectedIds: [],
      });
      get().setStatus(
        `Imported ${result.pages.length} page${result.pages.length === 1 ? "" : "s"}.${result.unresolvedRefs.length ? ` ${result.unresolvedRefs.length} local references were left untouched (import from a folder to copy assets).` : ""}`,
        "info",
      );
      return result;
    },

    importSiteDir: async (dir) => {
      // Igual que importHtml: sin proyecto, se crea uno desde la carpeta.
      let project = get().project;
      if (!project) {
        project = createProject("Imported site");
      }
      const result = await importFromDirectory(dir, project, {
        readDir: importInvoke.readDir,
        readTextFile: (path) => invoke<string>("read_text_file", { path }),
        importAsset: importInvoke.importAsset,
      });
      const homePage = result.pages.find((p) => p.fileName === "index.html") ?? result.pages[0];
      const named = homePage ? { ...project, name: homePage.name || project.name } : project;
      set({
        project: named,
        dirty: true,
        activePageId: named.homepageId,
        selectedIds: [],
      });
      get().setStatus(
        `Imported ${result.pages.length} page${result.pages.length === 1 ? "" : "s"}, ${result.copiedAssets.length} asset${result.copiedAssets.length === 1 ? "" : "s"}.`,
        "success",
      );
      return result;
    },

    // ---------------- export ----------------
    exportSite: async (destDir, opts) => {
      const { project, projectDir } = get();
      if (!project || !projectDir) throw new Error("Save the project before exporting.");
      const report = await exportProject(
        project,
        projectDir,
        {
          destDir,
          minifyCss: opts?.minifyCss ?? false,
          minifyHtml: opts?.minifyHtml ?? false,
          skipUnusedAssets: opts?.skipUnusedAssets ?? true,
          exportLabels: opts?.exportLabels ?? false,
          absolutePaths: opts?.absolutePaths ?? false,
          websiteUrl: opts?.websiteUrl ?? "",
          // La exportación respeta el modo en que se diseñó (salvo que el
          // diálogo indique lo contrario). En oscuro se añade también el fondo
          // de página, para que el sitio exportado se vea como en el editor.
          dark: opts?.dark ?? get().appearance === "dark",
          darkBackground: opts?.dark ?? get().appearance === "dark",
        },
        {
          readAsset: (dir, name) => invoke<string>("read_asset_data_url", { projectDir: dir, fileName: name }),
          writeFiles: exportInvoke.writeFiles,
          listDir: exportInvoke.listDir,
        },
      );
      set({ lastExport: report, dialogs: { ...get().dialogs, export: false } });
      get().setStatus(`Exported ${report.files.length} files (${Math.round(report.totalBytes / 1024)} KB).`, "success");
      return report;
    },

    rebuildPreview: async () => {
      const { project, projectDir } = get();
      if (!project || !projectDir || !get().previewActive) return;
      const run = async (): Promise<void> => {
        try {
          await exportProject(project, projectDir, {
            destDir: `${projectDir}/.preview`,
            minifyCss: false,
            minifyHtml: false,
            skipUnusedAssets: false,
            exportLabels: false,
            absolutePaths: false,
            websiteUrl: "",
            liveReload: true,
            cacheBust: Date.now().toString(36),
            dark: get().appearance === "dark",
          }, {
            readAsset: (dir, name) => invoke<string>("read_asset_data_url", { projectDir: dir, fileName: name }),
            writeFiles: exportInvoke.writeFiles,
            listDir: exportInvoke.listDir,
          });
          await invoke("bump_preview_version");
        } catch (err) {
          // La recarga en vivo no debe interrumpir la edición, pero un fallo
          // silencioso deja el preview obsoleto sin explicación: se avisa.
          get().setStatus(
            `Preview did not update: ${err instanceof Error ? err.message : String(err)}`,
            "error",
          );
        }
      };
      // Encadenar: si ya hay una reconstrucción en curso, esta espera su turno.
      const next = previewRebuildQueue.then(run, run);
      previewRebuildQueue = next;
      await next;
    },

    startBrowserPreview: async () => {
      const { project, projectDir } = get();
      if (!project || !projectDir) {
        get().setStatus("Save the project before previewing in a browser.", "error");
        return;
      }
      // Si el servidor YA está sirviendo, no lo paramos ni lo reiniciamos:
      // solo abrimos la página activa en el navegador (así se puede cambiar de
      // página en el menú Pages y volver a pulsar preview sin darle a Stop).
      if (get().previewActive) {
        const previewUrl = previewStartUrl(get().activePage(), PREVIEW_PORT);
        try {
          const { openUrl } = await import("@tauri-apps/plugin-opener");
          await openUrl(previewUrl);
          get().setStatus(`Preview live at ${previewUrl} — edits reload automatically`, "success");
        } catch (err) {
          get().setStatus(`Could not open the browser: ${err instanceof Error ? err.message : String(err)}`, "error");
        }
        return;
      }
      const previewDir = `${projectDir}/.preview`;
      try {
        set({ previewActive: false });
        await get().stopBrowserPreview(); // free the port if already serving
        get().setStatus("Building preview…", "info");
        await exportProject(project, projectDir, {
          destDir: previewDir,
          minifyCss: false,
          minifyHtml: false,
          skipUnusedAssets: false,
          exportLabels: false,
          absolutePaths: false,
          websiteUrl: "",
          liveReload: true,
          cacheBust: Date.now().toString(36),
          // El preview refleja el modo de la app (clase dark en <html>).
          dark: get().appearance === "dark",
        }, {
          readAsset: (dir, name) => invoke<string>("read_asset_data_url", { projectDir: dir, fileName: name }),
          writeFiles: exportInvoke.writeFiles,
          listDir: exportInvoke.listDir,
        });
        await invoke("start_preview_server", { dir: previewDir, port: PREVIEW_PORT });
        set({ previewActive: true });
        // Abrir la página ACTIVA, no siempre la portada (si está oculta no se
        // exporta: caemos a index.html para no acabar en un 404).
        const previewUrl = previewStartUrl(get().activePage(), PREVIEW_PORT);
        const { openUrl } = await import("@tauri-apps/plugin-opener");
        await openUrl(previewUrl);
        get().setStatus(`Preview live at ${previewUrl} — edits reload automatically`, "success");
      } catch (err) {
        set({ previewActive: false });
        get().setStatus(`Preview failed: ${err instanceof Error ? err.message : String(err)}`, "error");
      }
    },

    stopBrowserPreview: async () => {
      set({ previewActive: false });
      await invoke("stop_preview_server", { port: PREVIEW_PORT }).catch(() => {});
    },
    /**
     * Abre en el navegador la página activa SIN tocar el servidor. Se usa al
     * cambiar de página con el preview en marcha: el navegador sigue a la
     * selección (no se puede recargar una pestaña ajena, pero sí enfocarla en
     * la URL correcta).
     */
    focusPreviewPage: async () => {
      const { projectDir, previewActive } = get();
      if (!projectDir || !previewActive) return;
      const previewUrl = previewStartUrl(get().activePage(), PREVIEW_PORT);
      try {
        const { openUrl } = await import("@tauri-apps/plugin-opener");
        await openUrl(previewUrl);
      } catch {
        // Silencioso: el usuario siempre puede pulsar «Open in browser».
      }
    },

    exportReactSite: async (destDir, dialect, opts) => {
      const { project, projectDir } = get();
      if (!project || !projectDir) throw new Error("Save the project before exporting.");
      const { files } = buildReactFiles(project, dialect);
      const payload = files.map((f) => ({
        path: f.path,
        data_base64: bytesToBase64(f.content),
      }));
      // Compiled CSS (same pipeline as the HTML export).
      const entry = tailwindEntryCss(project);
      const bodies = project.pages
        .filter((p) => !p.hidden)
        .map((p) => serializeBodyContent(resolveExportRoot(p.root, project.components)));
      const { css } = await compileTailwindCss(bodies, entry);
      const cssParts = [css, project.globalCss.trim()].filter(Boolean);
      const globalCss = cssParts.join("\n\n");
      payload.push({ path: "src/styles.css", data_base64: bytesToBase64(globalCss) });

      // Assets.
      if (!opts?.skipUnusedAssets) {
        for (const a of project.assets) {
          const url = await invoke<string>("read_asset_data_url", { projectDir: projectDir, fileName: a.name });
          payload.push({ path: `public/assets/${a.name}`, data_base64: url.slice(url.indexOf(",") + 1) });
        }
      }

      const result = await invoke<{ written: string[]; total_bytes: number }>("write_export_files", {
        destDir,
        files: payload,
      });
      get().setStatus(`Exported ${result.written.length} React files.`, "success");
      return { files: result.written, warnings: [], totalBytes: result.total_bytes };
    },

    // ---------------- recovery ----------------
    autosave: async () => {
      const { project, projectDir, dirty } = get();
      if (!project || !projectDir || !dirty) return;
      try {
        await invoke("save_recovery", {
          projectDir,
          name: "autosave.json",
          contents: JSON.stringify(project),
        });
      } catch {
        // Recovery failures must never interrupt editing.
      }
    },

    checkRecovery: async () => {
      const { projectDir } = get();
      if (!projectDir) return;
      try {
        const names = await invoke<string[]>("list_recovery", { projectDir });
        if (names.length > 0) set({ dialogs: { ...get().dialogs, recovery: names } });
      } catch {
        // ignore
      }
    },

    restoreRecovery: async (name) => {
      const { projectDir } = get();
      if (!projectDir) return;
      try {
        const raw = await invoke<string>("read_recovery", { projectDir, name });
        const { project } = validateProject(JSON.parse(raw) as unknown);
        if (!project) throw new Error("Recovery file is not valid.");
        resetHistory();
        set({ project, activePageId: project.homepageId, selectedIds: [], dirty: true, dialogs: { ...get().dialogs, recovery: null } });
        get().setStatus("Recovered the autosave snapshot. Save the project to keep it.", "success");
      } catch (err) {
        get().setStatus(`Recovery failed: ${String(err)}`, "error");
      }
    },

    discardRecovery: () => set({ dialogs: { ...get().dialogs, recovery: null } }),
  };
});

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------

function slugFile(name: string): string {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return `${slug || "page"}.html`;
}

function uniqueFileName(project: Project, fileName: string): string {
  if (!project.pages.some((p) => p.fileName === fileName)) return fileName;
  const base = fileName.replace(/\.html$/, "");
  let i = 2;
  while (project.pages.some((p) => p.fileName === `${base}-${i}.html`)) i += 1;
  return `${base}-${i}.html`;
}

/** Chooses the deepest selected container, else the page body. */
function defaultInsertParent(root: EditorNode, selectedIds: string[]): string {
  for (const id of selectedIds) {
    const node = findById(root, id);
    if (node && isElementNode(node) && node.tag !== "body") {
      // Prefer the element itself when it is a container, else its parent.
      if (["div", "section", "main", "header", "footer", "article", "aside", "nav", "ul", "ol", "form", "figure", "td", "li", "details", "summary", "template"].includes(node.tag)) {
        return node.id;
      }
      const parent = findParent(root, id);
      if (parent && parent.tag !== "body") return parent.id;
      return root.id;
    }
  }
  return root.id;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Resolves component instances for export (template content, not placeholders). */
function resolveExportRoot(root: EditorNode, defs: ComponentDef[]): EditorNode {
  return resolveComponents(root, defs);
}

/** Sends a command to the canvas iframe (best effort; the Canvas registers it). */
let postCanvasCommand: (message: unknown) => void = () => {};
export function setCanvasCommandPoster(fn: (message: unknown) => void): void {
  postCanvasCommand = fn;
}

const PREVIEW_PORT = 41731;
/**
 * Cola de reconstrucciones del preview: los edits llegan en ráfagas y dos
 * exports concurrentes escribiendo el mismo directorio dejan el preview a medias
 * (páginas sin actualizar). Se encadenan para que solo corra una a la vez.
 */
let previewRebuildQueue: Promise<void> = Promise.resolve();

/** Breakpoint variants are mutually exclusive in the inspector. */
const BREAKPOINT_VARIANTS = new Set(["sm", "md", "lg", "xl", "2xl", "3xl"]);

function loadFavorites(): string[] {
  try {
    const raw = localStorage.getItem("tailwindstudio:favorites");
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function kindFor(name: string): "image" | "font" | "svg" | "video" | "other" {
  if (/\.svg$/i.test(name)) return "svg";
  if (/\.(woff2?|ttf|otf)$/i.test(name)) return "font";
  if (/\.(mp4|webm)$/i.test(name)) return "video";
  if (/\.(png|jpe?g|gif|webp|avif|ico)$/i.test(name)) return "image";
  return "other";
}

export type { LibraryComponent };
