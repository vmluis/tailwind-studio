# Known Limitations

Honest list of current limitations, why they exist, and the realistic
alternative for each. Nothing here is hidden behind the UI.

## Styling / Tailwind

1. **JS-based Tailwind plugins are not supported.**
   Why: Tailwind's compiler runs inside the app's WebKit engine
   (`@tailwindcss/browser`, the same v4.3.3 code as the npm package); the
   Node plugin API cannot execute there. CSS/theme customization
   (`@theme`, custom utilities in the entry CSS, `@source` safelist) works
   fully.
   Alternative: export the site and run the official Tailwind CLI
   (`npx @tailwindcss/cli -i src/input.css -o assets/main.css --minify`) with
   your JS plugin; the HTML output is standard. The project's entry CSS is
   editable in Settings → CSS so it can be used as the CLI input.
2. **Group/peer variants are not one-click.**
   Alternative: add the `group`/`peer` marker class (Attributes tab), then
   use the variant chips — `group-hover:` etc. utilities parse and round-trip.
3. ~~No margin/padding drag handles~~ — **implemented**: drag a selection
   edge (Pad/Mar mode toggle); values are written as Tailwind utilities.
4. **SASS is not supported.** The project uses plain CSS + Tailwind.
5. **Animation timeline (scroll/hover/load keyframes) not implemented.**
   Transition/transform utilities and arbitrary CSS are available; import of
   existing `@keyframes` in page CSS works.
   → Nota de auditoría: la realidad actual es que SÍ existe un panel de
   Animation con presets, duración/easing/iterations y triggers
   (load/hover/focus/scroll), más un runtime exportado
   (`assets/scroll-animations.js`). Esta entrada quedó obsoleta; se mantiene
   solo la ausencia de una línea de tiempo multipropiedad (tipo editor de
   vídeo), que no está implementada.

## Canvas / editing

6. **WebKit rendering, not Chromium.** All modern CSS used by Tailwind v4 is
   supported; obscure engine-specific rendering may differ from Chrome.
7. **Canvas assets are inlined as data URLs** (srcdoc iframe) — very large
   images can make canvas renders slower; the exported site uses real files.
8. **Panel rearrangement between the left/right sidebars is limited to
   resizing/collapsing** (custom layout persistence is not implemented).
9. **Component export/import as portable files** — components live inside
   the project file; there is no `.twcomp` sharing format yet.
   → Nota de auditoría: el formato `.twcomp` SÍ está implementado
   (File → Components: exportar/importar con validación y renombrado de
   colisiones). Queda como limitación real que los componentes compartidos no
   incluyen las definiciones de animación/tokens del proyecto de origen.

## Projects / files

9. **One `.tws` project per directory; no multi-window editing.**
10. **Project file edits by external tools are not watched** — reload the
    project (File → Open) if `project.json` changes outside the app.
11. **Asset optimization (compression/format conversion) is not implemented.**
    → Nota de auditoría: SÍ está implementado (re-codificado local con la caja
    de imágenes nativa + conversión a WebP con reescritura de referencias).
    Limitación real: solo PNG y JPEG se optimizan in situ; para GIF/WebP/AVIF
    la app rechaza la operación en el sitio y hay que convertir a WebP (archivo
    nuevo) para no cambiar el codec real bajo la misma extensión.


## Import / export

13. **Import assumes static HTML.** React/Vue apps import as editable HTML +
    preserved code regions, not as component trees (documented behavior; the
    importer never claims more).
14. **No export scripts / custom export selection / sitemap / asset URL
    versioning / absolute paths.** The output is a standard static site, so
    standard post-processing tools apply.
15. **Live browser preview** now auto-reloads: previews rebuild ~500ms after
    an edit and the page reloads (full refresh, not HMR). CSS-hot-swap without
    a page refresh and a framework dev server are not part of the static
    pipeline.
16. **Cerrar con el botón rojo de la ventana no pregunta por cambios sin
    guardar.** El menú Archivo → Cerrar sí confirma y ofrece guardar, pero el
    cierre nativo de macOS no se intercepta desde el frontend.
    Alternativa: el autosave escribe `.recovery/autosave.json` cada 20s y el
    diálogo de recuperación se ofrece al reabrir el proyecto (los proyectos
    nunca guardados fuera de disco deben guardarse la primera vez antes de
    cerrar).

## Testing

17. **Packaged-app GUI flows are not automated** (native dialogs need a user).
    They are marked "requires manual run" in docs/testing/test-results.md.
    The e2e suite covers the engine, export pipeline and UI shell in a browser
    harness instead.
19. **Los diálogos JavaScript nativos (`window.confirm`/`prompt`) no se muestran
    en el webview de Tauri** (WKWebView). Por eso TODAS las confirmaciones y
    peticiones de texto de la app usan diálogos internos in-app (mismo estilo,
    cierre por Escape/backdrop). Cualquier control nuevo debe usar
    `requestConfirm`/`requestPrompt` del store, nunca `window.confirm`.
18. **History performance on very large documents** is measured (≈6ms per
    transaction at ~1800 elements) but not benchmarked on low-end hardware.
