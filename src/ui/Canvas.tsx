/**
 * Visual canvas — the editable iframe with selection chrome.
 *
 * The iframe renders the real page (Tailwind compiled live by the Tailwind
 * runtime). The parent draws hover/selection/drop-indicator overlays *outside*
 * the iframe so editor chrome can never leak into exported HTML.
 *
 * Sync strategy: on document change we diff the IR tree and send targeted
 * patches (classes/attrs/text) when the structure is unchanged; a full
 * re-render happens on structural changes only.
 */

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { useStore } from "../state/store";
import { canvasEditorScript } from "../core/canvasScript";
import { buildDocument, collectInlineCss } from "../core/buildDoc";
import { serializeBodyContent } from "../core/serialize";
import { isElementNode, walkTree, type EditorNode } from "../core/types";
import { preloadAssets, inlineAssetUrls } from "../state/assets";
import { dragBus, useLibraryDrag } from "../state/dragBus";
import { setCanvasCommandPoster } from "../state/store";
import { canDropInto, nestingViolation } from "../core/tree";
import { SPECS_BY_ID } from "../core/specs";
import { readProperty } from "../core/inspector";
import { slugToFileName } from "../core/project";
import { BUILTIN_COMPONENTS } from "../core/components";

interface Rect {
  top: number;
  left: number;
  width: number;
  height: number;
}

interface DragState {
  componentId: string;
  kind: "builtin" | "user" | "outline" | "canvas";
  clientX: number;
  clientY: number;
  valid: boolean;
}

interface BoxModelPayload {
  rect: Rect;
  margin: { top: number; right: number; bottom: number; left: number };
  padding: { top: number; right: number; bottom: number; left: number };
}

interface DropTarget {
  parentId: string;
  position: { kind: "before"; refId: string } | { kind: "after"; refId: string } | { kind: "append" } | { kind: "prepend" };
  lineRect: Rect | null;
}

/** Serializes the active page body for the canvas. */
function useCanvasBody(assetsReady: boolean): string {
  const project = useStore((s) => s.project);
  const activePageId = useStore((s) => s.activePageId);
  const page = useStore((s) => s.activePage());
  return useMemo(() => {
    if (!page) return "";
    const html = serializeBodyContent(page.root, { includeIds: true });
    return inlineAssetUrls(html, project!, useStore.getState().projectDir);
    // `assetsReady` fuerza el recómputo cuando la caché de data-URLs se lena:
    // sin esto, una imagen insertada se veía rota hasta la siguiente edición.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project, activePageId, page?.root, assetsReady]);
}

export function Canvas() {
  const store = useStore();
  const { project, projectDir, page, viewport, zoom, previewDark, selectedIds } = {
    project: useStore((s) => s.project),
    projectDir: useStore((s) => s.projectDir),
    page: useStore((s) => s.activePage()),
    viewport: useStore((s) => s.viewport),
    zoom: useStore((s) => s.zoom),
    previewDark: useStore((s) => s.previewDark),
    selectedIds: useStore((s) => s.selectedIds),
  };
  void store;

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const lastStructure = useRef<string>("");
  const lastCss = useRef<string>("");
  const readyRef = useRef(false);

  const [hoverRect, setHoverRect] = useState<Rect | null>(null);
  const hoverIdRef = useRef<string | null>(null);
  const [selectedRects, setSelectedRects] = useState<Record<string, Rect>>({});
  const [drag, setDrag] = useState<DragState | null>(null);
  const [dropTarget, setDropTarget] = useState<DropTarget | null>(null);
  const [assetsReady, setAssetsReady] = useState(true);
  const [resize, setResize] = useState<{
    id: string;
    startW: number;
    startH: number;
    aspect: number;
    curW: number;
    curH: number;
  } | null>(null);
  const libraryDrag = useLibraryDrag();
  const [canvasDragId, setCanvasDragId] = useState<string | null>(null);
  const previewMode = useStore((s) => s.previewMode);
  const canvasBoxModel = useStore((s) => s.canvasBoxModel);
  const spacingMode = useStore((s) => s.spacingMode);
  const [boxModel, setBoxModel] = useState<{
    id: string;
    rect: Rect;
    margin: { top: number; right: number; bottom: number; left: number };
    padding: { top: number; right: number; bottom: number; left: number };
  } | null>(null);
  // El cuerpo depende de assetsReady: cuando la caché de data-URLs se lena
  // tras insertar/importar un asset, el lienzo debe recomponerse (si no, la
  // imagen se veía rota hasta la siguiente edición).
  const bodyHtml = useCanvasBody(assetsReady);

  const editorScript = useMemo(() => canvasEditorScript(), []);

  // Preload assets for the current project.
  useEffect(() => {
    if (!project) return;
    let cancelled = false;
    setAssetsReady(false);
    preloadAssets(project, projectDir).then(() => {
      if (!cancelled) setAssetsReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, [project, projectDir]);

  /** Posts a message to the iframe. */
  const post = useCallback((message: unknown) => {
    const iframe = iframeRef.current;
    if (iframe?.contentWindow) iframe.contentWindow.postMessage(message, "*");
  }, []);

  // Let store actions (e.g. animation replay) reach the iframe.
  useEffect(() => {
    setCanvasCommandPoster(post);
    return () => setCanvasCommandPoster(() => {});
  }, [post]);

  /** rAF-coalesced rect requests. */
  const rectRequest = useRef<number | null>(null);
  const requestRects = useCallback(() => {
    if (rectRequest.current !== null) return;
    rectRequest.current = requestAnimationFrame(() => {
      rectRequest.current = null;
      post({ type: "requestRects", ids: [...useStore.getState().selectedIds, hoverIdRef.current ?? ""].filter(Boolean) });
    });
  }, [post]);

  /** Structural signature of a tree — cheap comparison for full vs patch. */
  const structureSignature = useCallback((root: EditorNode): string => {
    const parts: string[] = [];
    walkTree(root, (n) => parts.push(`${n.id}:${n.tag}:${n.children.length}:${n.children.map((c) => c.id).join(",")}`));
    return parts.join("|");
  }, []);

  /** Full (re)render of the iframe document. */
  const fullRender = useCallback(() => {
    // Los blob: de previsualizaciones anteriores ya no los referencia nadie:
    // revocarlos evita fugas de memoria en sesiones largas de edición.
    for (const url of blobUrlsRef.current) URL.revokeObjectURL(url);
    blobUrlsRef.current = [];
    const state = useStore.getState();
    const activePage = state.activePage();
    if (!activePage || !state.project) return;
    const html = serializeBodyContent(activePage.root, { includeIds: true });
    const inlined = inlineAssetUrls(html, state.project, state.projectDir);
    void 0;
    // Preview mode runs page JS through a blob: URL (CSP script-src blob:).
    let jsBlobUrl: string | undefined;
    const combinedJs = [state.project.globalJs, activePage.js].filter((s) => s.trim().length > 0).join("\n\n");
    if (state.previewMode && combinedJs.trim().length > 0) {
      jsBlobUrl = URL.createObjectURL(new Blob([combinedJs], { type: "text/javascript" }));
      blobUrlsRef.current.push(jsBlobUrl);
    }
    const doc = buildDocument({
      project: state.project,
      page: activePage,
      context: "canvas",
      bodyHtml: inlined,
      pageJsBlobUrl: jsBlobUrl,
      inlineCss: collectInlineCss(state.project, activePage),
      dark: state.previewDark,
      runScripts: state.previewMode,
    });
    readyRef.current = false;
    const iframe = iframeRef.current;
    if (iframe) iframe.srcdoc = doc;
    lastStructure.current = structureSignature(activePage.root);
  }, [editorScript, structureSignature]);

  // Full re-render when the structure changes; property-only changes are
  // patched incrementally by the bodyHtml effect below. The injected CSS
  // (global + page styles, e.g. animation keyframes) also triggers a render.
  const inlineCss = page && project ? collectInlineCss(project, page) : "";
  useLayoutEffect(() => {
    if (!page || !project) {
      lastStructure.current = "";
      lastCss.current = "";
      return;
    }
    const signature = structureSignature(page.root);
    if (signature !== lastStructure.current || !readyRef.current || inlineCss !== lastCss.current) {
      lastCss.current = inlineCss;
      fullRender();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, project, inlineCss, structureSignature, fullRender]);

  // Preview mode changes the iframe document (scripts + interact) → re-render.
  useEffect(() => {
    lastStructure.current = "";
    readyRef.current = false;
    const activePage = useStore.getState().activePage();
    if (activePage) fullRender();
    post({ type: "setInteract", value: useStore.getState().previewMode });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previewMode, fullRender, post]);

  // Appearance change: rebuild the iframe document (html class + page
  // background follow the mode). Patching the DOM from here was unreliable
  // across engines; a full render is deterministic.
  useEffect(() => {
    lastStructure.current = "";
    readyRef.current = false;
    const activePage = useStore.getState().activePage();
    if (activePage) fullRender();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previewDark, fullRender]);

  // Interact mode: preview toggling.
  useEffect(() => {
    post({ type: "setInteract", value: false });
  }, [post]);

  // Box-model overlay toggle.
  useEffect(() => {
    post({ type: "setBoxModel", value: canvasBoxModel });
    if (!canvasBoxModel) setBoxModel(null);
  }, [canvasBoxModel, post]);

  // React to selection changes: draw overlays + scroll when needed.
  useEffect(() => {
    if (!readyRef.current) return;
    requestRects();
  }, [selectedIds, requestRects]);

  /** Builds patches by comparing the rendered HTML string vs the new one. */
  const lastHtml = useRef<string>("");
  const blobUrlsRef = useRef<string[]>([]);
  useEffect(() => {
    if (!readyRef.current || !page) return;
    if (bodyHtml === lastHtml.current) return;
    const patches = diffHtml(lastHtml.current, bodyHtml);
    lastHtml.current = bodyHtml;
    for (const patch of patches) post(patch);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bodyHtml, page, post]);

  // Liberar los blob: de previsualización al desmontar el lienzo.
  useEffect(() => {
    return () => {
      for (const url of blobUrlsRef.current) URL.revokeObjectURL(url);
      blobUrlsRef.current = [];
    };
  }, []);

  // ---- messages from the iframe ----
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const data = event.data as Record<string, unknown> | undefined;
      if (!data || typeof data !== "object" || typeof data["type"] !== "string") return;
      // Only accept messages from our iframe.
      const iframe = iframeRef.current;
      if (iframe && event.source !== iframe.contentWindow) return;

      switch (data["type"]) {
        case "ready": {
          readyRef.current = true;
          const state = useStore.getState();
          const activePage = state.activePage();
          lastHtml.current = activePage ? serializeBodyContent(activePage.root, { includeIds: true }) : "";
          requestRects();
          break;
        }
        case "selection": {
          if (useStore.getState().previewMode) break;
          const ids = (data["ids"] as string[]) ?? [];
          const mode = (data["mode"] as string) ?? "replace";
          useStore.getState().select(ids, mode === "toggle" ? "toggle" : "replace");
          break;
        }
        case "hover": {
          const id = (data["id"] as string) ?? null;
          hoverIdRef.current = id;
          if (!id) {
            setHoverRect(null);
          } else {
            requestRects();
          }
          break;
        }
        case "rects": {
          const entries = (data["entries"] as { id: string; rect: Rect | null }[]) ?? [];
          const selected: Record<string, Rect> = {};
          for (const entry of entries) {
            if (!entry.rect) continue;
            const state = useStore.getState();
            if (state.selectedIds.includes(entry.id)) selected[entry.id] = entry.rect;
            if (hoverIdRef.current === entry.id) setHoverRect(entry.rect);
          }
          setSelectedRects(selected);
          break;
        }
        case "textCommit": {
          if (useStore.getState().previewMode) break;
          const id = data["id"] as string;
          const text = data["text"] as string;
          if (id) useStore.getState().setTextOf(id, text);
          break;
        }
        case "textCancel":
          requestRects();
          break;
        case "dblclick": {
          useStore.getState().select([(data["id"] as string) ?? ""].filter(Boolean));
          break;
        }
        case "linkClicked": {
          const href = (data["href"] as string) ?? "";
          handleLink(href);
          break;
        }
        case "canvasDragStart": {
          if (useStore.getState().previewMode) break;
          const dragId = data["id"] as string;
          if (dragId) setCanvasDragId(dragId);
          break;
        }
        case "canvasDragEnd": {
          // The release happened inside the iframe; complete the drop here.
          window.dispatchEvent(new Event("canvas-drag-end"));
          break;
        }
        case "dndTarget": {
          const target = data["target"] as { id: string; position: string; rect: Rect } | null;
          if (!target || !drag) {
            setDropTarget(null);
            return;
          }
          const state = useStore.getState();
          const page = state.activePage();
          if (!page) return;
          const node = findNode(page.root, target.id);
          if (!node) return;
          if (drag.kind === "user") {
            // Los componentes del proyecto pueden ir a cualquier sitio válido:
            // validamos contra la etiqueta raíz real de la definición (antes se
            // asumía siempre "div", dejando pasar componentes con otra raíz).
            const def = state.project?.components.find((c) => c.id === drag.componentId);
            const rootTag = def?.root.tag ?? "div";
            setDropTarget({ parentId: node.id, position: { kind: "append" }, lineRect: target.rect });
            setDrag((d) => (d ? { ...d, valid: nestingViolation(node.tag, rootTag) === null } : d));
            return;
          }
          if (drag.kind === "canvas") {
            // Moving an existing node: validate against the content model.
            const source = findNode(page.root, drag.componentId);
            if (!source || source.id === node.id) {
              setDropTarget(null);
              return;
            }
            const probe = probeInsertion(page.root, node, target.position);
            const violation = canDropInto(
              findNode(page.root, probe.parentId) ?? page.root,
              source,
            );
            setDropTarget({ parentId: probe.parentId, position: probe.position, lineRect: target.rect });
            setDrag((d) => (d ? { ...d, valid: violation === null } : d));
            return;
          }
          const component = BUILTIN_COMPONENTS.find((c) => c.id === drag.componentId);
          if (!component) return;
          // Validate the drop with a probe insertion. Además del contenido del
          // nodo destino, validamos la etiqueta raíz del componente contra el
          // padre EFECTIVO (para before/after es el padre del destino); si no,
          // soltar junto a un <li> dentro de <ul> insertaba un <div> inválido.
          const probe = probeInsertion(page.root, node, target.position);
          const parentNode = findNode(page.root, probe.parentId);
          const rootTag = htmlRootTag(component.html);
          const valid = parentNode ? nestingViolation(parentNode.tag, rootTag) === null : probe.valid;
          setDropTarget({
            parentId: probe.parentId,
            position: probe.position,
            lineRect: target.rect,
          });
          setDrag((d) => (d ? { ...d, valid } : d));
          break;
        }
        case "boxModel": {
          const model = data["model"] as BoxModelPayload | null;
          setBoxModel(model ? { id: data["id"] as string, ...model } : null);
          break;
        }
        case "scrolled":
          requestRects();
          break;
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drag, requestRects]);

  // ---------- link handling ----------
  const handleLink = (href: string): void => {
    if (!href || href.startsWith("#") || href.startsWith("mailto:") || href.startsWith("tel:")) return;
    const state = useStore.getState();
    if (!state.project) return;
    const fileName = href.replace(/^\.?\//, "").split("#")[0];
    // Coincidencia por fileName (contrato de exportación) o por el slug del
    // NOMBRE de la página: un enlace «pricing.html» debe encontrar la página
    // llamada «Pricing» aunque su fileName sea otro (p. ej. tras renombrar).
    const wanted = (fileName ?? "").toLowerCase();
    const targetPage =
      state.project.pages.find((p) => p.fileName.toLowerCase() === wanted) ??
      state.project.pages.find((p) => slugToFileName(p.name) === wanted) ??
      state.project.pages.find((p) => slugToFileName(p.name).replace(/\.html$/, "") === wanted.replace(/\.html$/, ""));
    if (targetPage) {
      state.setActivePage(targetPage.id);
      state.setStatus(`Navigated to ${targetPage.name}`, "info");
    } else {
      const available = state.project.pages
        .filter((p) => !p.hidden)
        .map((p) => p.fileName)
        .join(", ");
      state.setStatus(
        `Link target “${href}” is external or missing. Pages: ${available || "(none)"}`,
        "info",
      );
    }
  };

  // Start/stop a canvas drag when the library begins one. Outline drags are
  // handled inside the panel and must not activate the canvas drag ghost.
  useEffect(() => {
    if (!libraryDrag || libraryDrag.kind === "outline") {
      setDrag(null);
      setDropTarget(null);
      return;
    }
    setDrag({
      componentId: libraryDrag.componentId,
      kind: libraryDrag.kind,
      clientX: -9999,
      clientY: -9999,
      valid: true,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [libraryDrag]);

  // Canvas element drag (started from the bridge when an element is dragged).
  useEffect(() => {
    if (!canvasDragId || previewMode) return;
    setDrag({ componentId: canvasDragId, kind: "canvas", clientX: -9999, clientY: -9999, valid: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canvasDragId, previewMode]);

  // ---------- drag & drop (library, user components, canvas elements) ----------
  // Mirrors of the drag state so completeDrag can run from any context
  // (window pointerup OR the bridge's canvasDragEnd message).
  const dragRef = useRef<DragState | null>(null);
  const dropRef = useRef<DropTarget | null>(null);
  useEffect(() => {
    dragRef.current = drag;
  }, [drag]);
  useEffect(() => {
    dropRef.current = dropTarget;
  }, [dropTarget]);

  /** Runs the pending drop (insert or move) and clears all drag state. */
  const completeDrag = useCallback((): void => {
    const state = useStore.getState();
    const target = dropRef.current;
    const currentDrag = dragRef.current;
    if (target && currentDrag?.valid) {
      if (currentDrag.kind === "user") {
        state.insertComponentInstance(currentDrag.componentId, target.parentId);
      } else if (currentDrag.kind === "canvas") {
        state.moveNodeTo(currentDrag.componentId, target.parentId, target.position);
      } else {
        state.insertAtDrop(currentDrag.componentId, { parentId: target.parentId, position: target.position });
      }
    }
    dragRef.current = null;
    dropRef.current = null;
    setDrag(null);
    setDropTarget(null);
    setCanvasDragId(null);
    post({ type: "canvasDragCancel" });
    dragBus.stop();
  }, [post]);

  // The bridge forwards the release for canvas drags (the iframe would
  // otherwise swallow the pointerup).
  useEffect(() => {
    if (!drag || drag.kind !== "canvas") return;
    const onEnd = (): void => completeDrag();
    window.addEventListener("canvas-drag-end", onEnd);
    return () => window.removeEventListener("canvas-drag-end", onEnd);
  }, [drag, completeDrag]);

  useEffect(() => {
    if (!drag) return;
    const onMove = (e: PointerEvent) => {
      setDrag((d) => (d ? { ...d, clientX: e.clientX, clientY: e.clientY } : d));
      const iframe = iframeRef.current;
      if (!iframe) return;
      const rect = iframe.getBoundingClientRect();
      post({
        type: "dndProbe",
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
      });
    };
    const onUp = (): void => {
        completeDrag();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setDrag(null);
        setDropTarget(null);
        setCanvasDragId(null);
        post({ type: "canvasDragCancel" });
        dragBus.stop();
      }
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("keydown", onKey);
    };
  }, [drag, completeDrag, post]);

  // ---------- canvas keyboard: delete duplicates selection etc are handled globally ----------

  const stageWidth = viewport.width;
  const stageHeight = viewport.height;

  const scale = zoom;

  const dropIndicator = useMemo(() => {
    if (previewMode) return null;
    if (!dropTarget || !dropTarget.lineRect) return null;
    const r = dropTarget.lineRect;
    const y = dropTarget.position.kind === "before" ? r.top : dropTarget.position.kind === "after" ? r.top + r.height : r.top + r.height / 2;
    return { top: y, left: r.left, width: r.width };
  }, [dropTarget]);

  /** Elements the resize handle supports: media + elements with size utilities. */
  const resizeRoot = useStore.getState().activePage()?.root ?? null;
  const resizeTarget = useMemo(() => {
    if (selectedIds.length !== 1 || previewMode || !resizeRoot) return null;
    const id = selectedIds[0]!;
    const node = findNode(resizeRoot, id);
    if (!node || !isElementNode(node)) return null;
    const media = ["img", "video", "iframe", "svg", "canvas", "object", "embed"];
    if (media.includes(node.tag)) return node.id;
    const hasSize = node.classes.some((c: string) =>
      /(^|:)(w|h|min-w|min-h|max-w|max-h)-/.test(c) || /(^|:)(w|h)-\[/.test(c),
    );
    if (hasSize) return node.id;
    return null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedIds, resizeRoot, previewMode]);

  const resizeRect = resizeTarget ? selectedRects[resizeTarget] : undefined;

  /** Spacing drag: dragging an edge handle adjusts padding/margin. */
  const onSpacingHandleDown = (
    e: ReactPointerEvent<HTMLDivElement>,
    side: "t" | "r" | "b" | "l",
  ): void => {
    if (e.button !== 0) return;
    const id = selectedIds[0];
    const page = useStore.getState().activePage();
    if (!id || !page) return;
    e.preventDefault();
    const node = findNode(page.root, id);
    if (!node || !isElementNode(node)) return;
    const spec = SPECS_BY_ID[useStore.getState().spacingMode]!;
    const current = readProperty(node.classes, spec, [], side);
    // Start value in Tailwind units (1 unit = 0.25rem = 4px by default).
    const raw = current.value;
    const startUnits = raw !== null && /^[\d.]+$/.test(raw) ? Number(raw) : 0;
    const outward = side === "t" || side === "b";
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // best effort
    }
    const startPointer = outward ? e.clientY : e.clientX;
    const onMove = (ev: PointerEvent): void => {
      const delta = (outward ? ev.clientY - startPointer : ev.clientX - startPointer) / zoom;
      // Dragging "out" (top up / left left) increases the spacing.
      const signed = side === "t" || side === "l" ? -delta : delta;
      const units = Math.max(0, Math.round(startUnits + signed / 4));
      useStore.getState().adjustSpacing(id, useStore.getState().spacingMode, side, String(units));
    };
    const onUp = (): void => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const onTagPointerDown = (e: ReactPointerEvent<HTMLDivElement>): void => {
    if (e.button !== 0) return;
    const id = selectedIds[0];
    if (!id) return;
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch (err) {
    }
    setCanvasDragId(id);
    setDrag({ componentId: id, kind: "canvas", clientX: e.clientX, clientY: e.clientY, valid: true });
  };

  const onResizeStart = (e: ReactPointerEvent<HTMLDivElement>): void => {
    if (!resizeTarget || !resizeRect) return;
    e.preventDefault();
    e.stopPropagation();
    const aspect = resizeRect.height > 0 ? resizeRect.width / resizeRect.height : 0;
    setResize({
      id: resizeTarget,
      startW: resizeRect.width,
      startH: resizeRect.height,
      aspect,
      curW: resizeRect.width,
      curH: resizeRect.height,
    });
    const onMove = (ev: PointerEvent): void => {
      setResize((r) => {
        if (!r) return r;
        const dx = (ev.clientX - e.clientX) / zoom;
        const dy = (ev.clientY - e.clientY) / zoom;
        let w = Math.max(8, r.startW + dx);
        let h = Math.max(8, r.startH + dy);
        if (ev.shiftKey && r.aspect > 0) {
          // Keep the aspect ratio, driven by width.
          h = Math.max(8, w / r.aspect);
        }
        useStore.getState().resizeElement(r.id, w, h);
        return { ...r, curW: w, curH: h };
      });
    };
    const onUp = (): void => {
      setResize(null);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  if (!page) {
    return (
      <div className="tw-canvas-empty">
        <div className="tw-empty">
          <div className="tw-empty-title">No page open</div>
          <div className="tw-empty-hint">Create or open a project to start designing.</div>
        </div>
      </div>
    );
  }

  return (
    <div className="tw-canvas" ref={scrollRef} onScroll={requestRects}>
      <div
        className="tw-canvas-stage"
        style={{
          width: stageWidth,
          height: stageHeight,
          transform: `scale(${scale})`,
        }}
      >
        <iframe
          ref={iframeRef}
          className="tw-canvas-frame"
          title="Page canvas"
          sandbox="allow-scripts allow-forms allow-modals allow-popups"
          onLoad={() => {
            // srcdoc is set imperatively; nothing to do on load.
          }}
        />
        {/* hover outline (design mode only) */}
        {hoverRect && !previewMode ? (
          <div
            className="tw-canvas-outline tw-canvas-outline-hover"
            style={{ top: hoverRect.top, left: hoverRect.left, width: hoverRect.width, height: hoverRect.height }}
          />
        ) : null}
        {/* selection outlines (design mode only) */}
        {!previewMode &&
          Object.entries(selectedRects).map(([id, rect]) => (
          <div
            key={id}
            className="tw-canvas-outline tw-canvas-outline-selected"
            style={{ top: rect.top, left: rect.left, width: rect.width, height: rect.height }}
          >
              <span className="tw-canvas-outline-label">{selectedLabel(id)}</span>
            </div>
          ))}
        {/* selection drag tag (reorder handle) */}
        {!previewMode && selectedIds.length === 1 && selectedRects[selectedIds[0]!] ? (
          <div
            className="tw-sel-drag-tag"
            style={{
              left: selectedRects[selectedIds[0]!]!.left,
              top: selectedRects[selectedIds[0]!]!.top - 22,
              transform: `scale(${1 / zoom})`,
              transformOrigin: "bottom left",
            }}
            onPointerDown={onTagPointerDown}
            title="Drag to reorder this element"
            role="button"
            aria-label="Drag to reorder"
            tabIndex={0}
          >
            <span className="tw-sel-drag-grip">⠿</span>
            <span className="tw-sel-drag-name">{selectedLabel(selectedIds[0]!)}</span>
          </div>
        ) : null}

        {/* spacing drag handles */}
        {!previewMode && selectedIds.length === 1 && selectedRects[selectedIds[0]!] && !drag
          ? (() => {
              const rect = selectedRects[selectedIds[0]!]!;
              const handle = (side: "t" | "r" | "b" | "l") => ({
                onPointerDown: (e: ReactPointerEvent<HTMLDivElement>) => onSpacingHandleDown(e, side),
                style: {
                  transform: `scale(${1 / zoom})`,
                  transformOrigin: "center",
                  // Handles sit INSIDE the element bounds so they align with
                  // the selection outline (nothing sticks out past the edges).
                  ...(side === "t" ? { left: rect.left, top: rect.top, width: rect.width, height: 6 } : {}),
                  ...(side === "b" ? { left: rect.left, top: rect.top + rect.height - 6, width: rect.width, height: 6 } : {}),
                  ...(side === "l" ? { left: rect.left, top: rect.top, height: rect.height, width: 6 } : {}),
                  ...(side === "r" ? { left: rect.left + rect.width - 6, top: rect.top, height: rect.height, width: 6 } : {}),
                },
                title: `Drag to change ${spacingMode} (${side === "t" ? "top" : side === "r" ? "right" : side === "b" ? "bottom" : "left"})`,
              });
              return (
                <>
                  <div className="tw-spacing-handle tw-spacing-handle-t" {...handle("t")} />
                  <div className="tw-spacing-handle tw-spacing-handle-b" {...handle("b")} />
                  <div className="tw-spacing-handle tw-spacing-handle-l" {...handle("l")} />
                  <div className="tw-spacing-handle tw-spacing-handle-r" {...handle("r")} />
                  <div
                    className="tw-spacing-mode"
                    style={{
                      left: rect.left + rect.width - 100,
                      top: rect.top + rect.height + 4,
                      transform: `scale(${1 / zoom})`,
                      transformOrigin: "top right",
                    }}
                  >
                    <button
                      type="button"
                      className={spacingMode === "padding" ? "is-active" : ""}
                      onClick={() => useStore.setState({ spacingMode: "padding" })}
                      title="Drag handles change padding"
                    >
                      Pad
                    </button>
                    <button
                      type="button"
                      className={spacingMode === "margin" ? "is-active" : ""}
                      onClick={() => useStore.setState({ spacingMode: "margin" })}
                      title="Drag handles change margin"
                    >
                      Mar
                    </button>
                  </div>
                </>
              );
            })()
          : null}

        {/* box model overlay */}
        {boxModel ? <BoxModelOverlay model={boxModel} /> : null}

        {/* resize handle */}
        {resizeRect && resizeTarget && !drag ? (
          <>
            <div
              className="tw-resize-handle"
              style={{
                left: resizeRect.left + resizeRect.width - 5,
                top: resizeRect.top + resizeRect.height - 5,
                transform: `scale(${1 / zoom})`,
              }}
              onPointerDown={onResizeStart}
              title="Drag to resize (Shift: keep aspect ratio)"
              role="slider"
              aria-label="Resize element"
              tabIndex={0}
              onKeyDown={(e) => {
                if (!resizeTarget) return;
                const step = e.shiftKey ? 0.1 : 0.02;
                if (e.key === "ArrowRight") {
                  useStore.getState().resizeElement(resizeTarget, resizeRect.width * (1 + step), null);
                } else if (e.key === "ArrowLeft") {
                  useStore.getState().resizeElement(resizeTarget, resizeRect.width * (1 - step), null);
                } else if (e.key === "ArrowDown") {
                  useStore.getState().resizeElement(resizeTarget, null, resizeRect.height * (1 + step));
                } else if (e.key === "ArrowUp") {
                  useStore.getState().resizeElement(resizeTarget, null, resizeRect.height * (1 - step));
                }
              }}
            />
            <span
              className="tw-resize-badge"
              style={{
                left: resizeRect.left,
                top: resizeRect.top + resizeRect.height + 4,
              }}
            >
              {resize
                ? `${Math.round(resize.curW)} × ${Math.round(resize.curH)}`
                : `${Math.round(resizeRect.width)} × ${Math.round(resizeRect.height)}`}
            </span>
          </>
        ) : null}

        {/* drop indicator */}
        {dropIndicator ? (
          <div
            className={`tw-drop-line${drag?.valid ? "" : " is-invalid"}`}
            style={{ top: dropIndicator.top, left: dropIndicator.left, width: dropIndicator.width }}
          />
        ) : null}
      </div>

      {/* drag ghost */}
      {drag ? (
        <div
          className={`tw-drag-ghost${drag.valid === false ? " is-invalid" : ""}`}
          style={{ left: drag.clientX + 12, top: drag.clientY + 12 }}
        >
          {drag.kind === "canvas" ? (findNode(page.root, drag.componentId)?.tag ?? "element") : componentName(drag.componentId)}
        </div>
      ) : null}

      {!assetsReady ? (
        <div className="tw-canvas-loading">Loading assets…</div>
      ) : null}
    </div>
  );
}

function componentName(id: string): string {
  return BUILTIN_COMPONENTS.find((c) => c.id === id)?.name ?? "Element";
}

/** Etiqueta raíz de la plantilla HTML de un componente de biblioteca. */
function htmlRootTag(html: string): string {
  const m = html.match(/<([a-z0-9-]+)/i);
  return m ? m[1]!.toLowerCase() : "div";
}


function selectedLabel(id: string): string {
  const state = useStore.getState();
  const page = state.activePage();
  if (!page) return "";
  const node = findNode(page.root, id);
  return node?.label || node?.tag || "";
}

function findNode(root: EditorNode, id: string): EditorNode | null {
  let found: EditorNode | null = null;
  walkTree(root, (n) => {
    if (n.id === id) found = n;
  });
  return found;
}

/** Computes insertion validity and the effective parent for a drop probe. */
function probeInsertion(
  root: EditorNode,
  node: EditorNode,
  position: string,
): { valid: boolean; parentId: string; position: DropTarget["position"] } {
  const parent = findParentOf(root, node.id) ?? root;
  if (position === "inside") {
    const violation = isElementNode(node) ? nestingViolation(node.tag, "div") : null;
    return { valid: violation === null, parentId: node.id, position: { kind: "append" } };
  }
  const kind = position === "before" ? "before" : "after";
  return { valid: true, parentId: parent.id, position: { kind, refId: node.id } };
}

function findParentOf(root: EditorNode, id: string): EditorNode | null {
  let parent: EditorNode | null = null;
  walkTree(root, (n) => {
    for (const c of n.children) {
      if (c.id === id) parent = n;
    }
  });
  return parent;
}

// ---------------------------------------------------------------------------
// HTML diffing for incremental patches
// ---------------------------------------------------------------------------

/** Extracts (id → class attr / text) from serialized HTML with ids. */
function parseIdMap(html: string): Map<string, { cls: string; text: string; attrs: Record<string, string> }> {
  const map = new Map<string, { cls: string; text: string; attrs: Record<string, string> }>();
  const tagRe = /<([a-z0-9-]+)((?:\s+[a-zA-Z-]+(?:="[^"]*")?)*)\s*>/g;
  let m: RegExpExecArray | null;
  while ((m = tagRe.exec(html)) !== null) {
    const attrsStr = m[2] ?? "";
    const idMatch = attrsStr.match(/\sdata-tw-id="([^"]+)"/);
    if (!idMatch) continue;
    const id = idMatch[1]!;
    const clsMatch = attrsStr.match(/\sclass="([^"]*)"/);
    const attrs: Record<string, string> = {};
    const attrRe = /\s([a-zA-Z-]+)(?:="([^"]*)")?/g;
    let am: RegExpExecArray | null;
    while ((am = attrRe.exec(attrsStr)) !== null) {
      const name = am[1]!;
      if (name === "data-tw-id") continue;
      attrs[name] = am[2] ?? "";
    }
    map.set(id, { cls: clsMatch?.[1] ?? "", text: "", attrs });
  }
  // Text nodes: cheap text extraction between the tag and the next tag.
  const parts = html.split(/(<[^>]+>)/);
  let currentId: string | null = null;
  for (const part of parts) {
    if (part.startsWith("<") && part.endsWith(">")) {
      const idMatch = part.match(/data-tw-id="([^"]+)"/);
      currentId = idMatch ? idMatch[1]! : null;
      continue;
    }
    if (currentId) {
      const entry = map.get(currentId);
      if (entry) entry.text += part;
    }
  }
  return map;
}

function diffHtml(oldHtml: string, newHtml: string): unknown[] {
  const before = parseIdMap(oldHtml);
  const after = parseIdMap(newHtml);
  const patches: unknown[] = [];
  for (const [id, entry] of after) {
    const prev = before.get(id);
    if (!prev) continue; // new node: handled by full render elsewhere
    if (prev.cls !== entry.cls) {
      patches.push({ type: "patchClasses", id, classes: entry.cls });
    }
    if (prev.text.trim() !== entry.text.trim()) {
      patches.push({ type: "patchText", id, text: decodeText(entry.text) });
    }
    for (const [name, value] of Object.entries(entry.attrs)) {
      if (prev.attrs[name] !== value) {
        patches.push({ type: "patchAttr", id, name, value });
      }
    }
    for (const name of Object.keys(prev.attrs)) {
      if (!(name in entry.attrs)) {
        patches.push({ type: "patchAttr", id, name, value: null });
      }
    }
  }
  return patches;
}

function decodeText(htmlText: string): string {
  return htmlText
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&");
}

/** Box-model overlay: margin, padding and border boxes for the hovered element. */
function BoxModelOverlay({ model }: { model: { rect: Rect; margin: Sides; padding: Sides } }) {
  const r = model.rect;
  const m = model.margin;
  const p = model.padding;
  return (
    <>
      {/* padding box (inside the border box) */}
      <div
        className="tw-boxmodel-padding"
        style={{
          left: r.left + p.left,
          top: r.top + p.top,
          width: Math.max(0, r.width - p.left - p.right),
          height: Math.max(0, r.height - p.top - p.bottom),
        }}
      />
      {/* margin box (outside the border box) */}
      <div
        className="tw-boxmodel-margin"
        style={{
          left: r.left - m.left,
          top: r.top - m.top,
          width: r.width + m.left + m.right,
          height: r.height + m.top + m.bottom,
        }}
      />
      {/* border box */}
      <div
        className="tw-boxmodel-border"
        style={{ left: r.left, top: r.top, width: r.width, height: r.height }}
      />
    </>
  );
}

interface Sides {
  top: number;
  right: number;
  bottom: number;
  left: number;
}
