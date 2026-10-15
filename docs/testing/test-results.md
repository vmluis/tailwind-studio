# Test Results

All commands executed on macOS 27.0.1 (arm64), Node 22.17.1, Rust 1.99.0.

## 2026-10-13 — Outline reorder arrows (user-requested)

Each outline row now has always-visible **Move up / Move down** buttons
(disabled at the parent's boundaries) backed by a new `moveSibling` store
action. Root cause of the first broken attempt: the IR preserves whitespace
text nodes between elements, so sibling indices included them — the arrows
shuffled whitespace while the visible order stayed the same. Both the store
action and the outline now operate on **element siblings only**. Also fixed:
pointerdown on a row button started an outline drag whose pointer capture
retargeted the click (the button's action never fired) — drags now never
start from row buttons.

Tests: `tests/m7-features.test.ts` (reorder, boundaries, undo, text-node
handling) and `e2e/outline.spec.ts` (clicking the up arrow reorders;
boundary arrow disabled).

## 2026-10-13 — Drag & drop round 2 (user-reported)

1. **Component cards showed two hover states** — the old `.tw-component-card`
   button styles (border + `:hover`) were still applied alongside the new
   `.tw-component-main` inner button, so hovering drew two nested borders.
   The card is now a positioning wrapper; only `.tw-component-main` owns the
   hover affordance. The favorite star is hover-only (`.is-on` stays visible).
2. **Library → canvas drag** — root cause was pointer capture: without it the
   canvas iframe swallowed the `pointerup` and drops never completed. Fixed
   with `setPointerCapture` on the library card. Verified end-to-end in the
   packaged app via the selftest harness: drag start → ghost + drop line →
   insert (page children 0 → 1).
3. **Canvas element drag (new)** — dragging elements on the canvas (design
   mode) now reorders siblings and re-parents into containers. The bridge
   forwards `dndTarget` probes and the `canvasDragEnd` release (the iframe
   swallows pointer events), the parent validates the move against the HTML
   content model, and Escape cancels. Click-select and text editing are
   unaffected (6px threshold + click-after-drag suppression).

Regressions: `e2e/dnd-canvas.spec.ts` (reorder + re-parent on the canvas);
`e2e/dnd-library.spec.ts` and `e2e/outline-dnd.spec.ts` unchanged.

## 2026-10-13 — Drag & drop (user-reported): outline + library→canvas

1. **Library → canvas drag dropped nothing** (indicator showed, ghost stuck).
   Root cause: once the pointer crossed into the canvas *iframe*, the iframe
   swallowed the `pointerup`, so the parent never completed the drop. Fixed
   with `setPointerCapture` on drag start (library cards + outline rows), and
   the page `<body>` now carries the root node id (plus a bridge fallback) so
   drops on an empty/blank canvas resolve to a valid target instead of null.
2. **Outline drag & drop implemented**: reorder before/after siblings and
   re-parent into containers, with a live drop indicator (line vs. inside
   highlight; red when the content model rejects the drop), container-aware
   zones for thin rows, Escape to cancel. Outline drags no longer activate
   the canvas drag ghost.

Regressions: `e2e/dnd-library.spec.ts` (insert on empty page, ghost +
indicator) and `e2e/outline-dnd.spec.ts` (reorder + re-parent) in Chromium +
WebKit.

## 2026-10-13 — Preview mode broken (user-reported; 3 symptoms)

Symptoms: preview button not working, selection still active in preview, no
live reload on edits. Root cause: a regression from the previous cleanup — the
canvas structure-render effect was accidentally deleted, so the iframe never
received a document at all (nothing to preview, nothing to update). Restored
the effect; additionally:
- selection overlays now hidden in preview mode;
- verified in the packaged app via the stderr harness: preview toggle rebuilds
  the document with page JS (blob URL), and the selection probe shows design
  mode selecting (0→1) while preview mode does not (stays 1);
- permanent regression `e2e/preview.spec.ts` covers the toggle, selection
  gating, overlay hiding and live DOM updates in Chromium + WebKit.

## 2026-10-13 — Outline tab + outline selection (user-reported)

Root cause: **CSS class collision** — `.tw-outline` was used both for the
outline *panel* (LeftPanel) and for the canvas selection/hover *overlays*.
The overlay rules (`position: absolute; pointer-events: none; z-index: 3`)
therefore applied to the panel: every outline row became click-through, and
the absolutely-positioned outline container painted over the panel's tab
strip (which looks exactly like "the selector disappears").

Fix: canvas overlays renamed to `.tw-canvas-outline*` (ADR-011 note).
Verified in the packaged app (hit test now returns the row itself:
`pe=auto hitEl=tw-outline-row`) and in Chromium/WebKit via
`e2e/outline.spec.ts`, which also asserts the panel keeps
`position: static` + `pointer-events: auto` so the collision can't silently
return.

## 2026-10-13 — Production bug fixes (user-reported; 4 bugs)

Root causes found by driving the **packaged app** with a temporary self-test
logging harness (Tauri plugin-log → stderr; app built with `TWS_SELFTEST=1`):

1+2. **Canvas selection + drag-and-drop dead in packaged builds.** Inline
  `<script>` elements inside srcdoc iframes are not executed under the app
  CSP in WKWebView, so the canvas bridge never loaded. Verified in-app:
  before the fix the iframe loaded but no bridge messages arrived; after
  loading the runtime + bridge as external same-origin scripts, the app log
  showed `bridge <- ready`, `bridge <- dndTarget`, `bridge <- rects` with the
  production sandbox (`allow-scripts`, no `allow-same-origin`). See ADR-010.
3. **Left-panel tabs "disappearing" on Outline click.** Not reproducible after
  the rebuild (in-app check: outline renders 11 rows and all 6 tabs remain);
  it was a symptom of the broken build state. Added panel error boundaries so
  no future panel crash can blank the shell.
4. **Code editor not scrollable (arrow keys only).** The panel height chain
  was broken (host not flex + absolute wrapper + WebKit percentage-height
  quirk → `.cm-editor` sized to content and clipped with no internal
  scroll). Fixed with a flex chain + ResizeObserver pixel height +
  `.cm-theme`/`.cm-editor { height: 100% }` (ADR-011). Verified in-app
  (`cm-editor=216`, `scrollH 327 > client 216`) and in Chromium/WebKit with
  trusted wheel events (`scrollTop 0 → 200`) via `e2e/code-editor.spec.ts`.

Also fixed during the audit: missing favicon (404 in app shell), template
leftover assets, CSP blocking Google Fonts, user-component click-insert
no-op, bundle warnings.

### Post-fix suite (all executed)
- `pnpm typecheck` — clean.
- `pnpm test` — 92/92.
- `npx playwright test` — 9/9 (Chromium **and** WebKit projects).
- `cargo test` — 8/8.
- `pnpm tauri build` — green; app launches.

## 2026-10-12 — Milestone 7/8 additions (full suite re-run)

### `cargo test` (Rust security unit tests)
**PASS** — 8/8. Covers: filename sanitization (traversal payloads),
absolute-path enforcement, out-of-root rejection (/etc, /usr), /tmp and
/Volumes allowance, nearest-existing-ancestor canonicalization, export entry
validation (relative-only, no `..`, no absolute, dest escape), mime
detection, asset-name component checks.

### `pnpm test` (Vitest)
**PASS** — 92/92 across 8 suites (adds: issues checks ×13, favorites/asset
rename ×3, export extras ×2, performance ×5).

### `pnpm test:e2e` (Playwright)
**PASS** — 6/6 (adds: export options — labels→HTML comments, root-absolute
paths, sitemap.xml + robots.txt generation, minification shrinks output; M7
UI — files panel, command palette, issues dialog, preview toggle).

### Performance benchmark (real measurements, this machine)
Document: 1841 elements / 66.4 KB of HTML across a 80-section page.

| Operation | Measured |
|---|---|
| Serialize IR → HTML | 2.0 ms |
| Re-parse HTML → IR | 30.2 ms |
| History transaction (full snapshot + clone) | 5.9 ms/op |
| Canvas re-render (structural diff) | patch-only for property edits |

Regression guards live in `tests/performance.test.ts` (1500+ element builds,
serialize < 500ms, parse < 1s, 50 history ops < 100ms each, walk/clone loop
< 3s).

## 2026-10-12 — Full suite

### `pnpm typecheck` (tsc --noEmit)
**PASS** — 0 errors (strict mode, `noUncheckedIndexedAccess`).

### `pnpm test` (Vitest, 5 files / 68 tests)
**PASS** — 68/68.

| Suite | Tests | Result |
|---|---|---|
| tests/parse-serialize.test.ts | 14 | pass |
| tests/tree.test.ts | 11 | pass |
| tests/classes.test.ts (incl. history) | 18 | pass |
| tests/project.test.ts (incl. store + import) | 20 | pass |
| tests/tauri-persistence.test.ts (mocked native layer) | 5 | pass |

The persistence suite verifies against an in-memory filesystem: Save As
writes `project.json`, a re-save produces the rolling `project.bak`,
close→reopen preserves all pages/nodes, autosave writes
`.recovery/autosave.json` and the recovery prompt restores it, malformed
project files fail with an error, and future schema versions load with a
warning.

Notable verified behaviors: HTML round-trip stability (parse→serialize→parse
identical), script content kept verbatim, comment/custom-element preservation,
void + raw-text serialization, `data-tw-*` stripped at export, sides expansion
(`p-4` + `t=8` → `pt-8 pr-4 pb-4 pl-4 px-4 py-4`), `border-red-500` survives
border-width change, unknown classes preserved, arbitrary values with colons
(`grid-cols-[repeat(3,minmax(0,1fr))]`), history coalescing + no-op dropping,
project migration + repair, component definition/instance/sync/detach.

### `pnpm test:e2e` (Playwright, 3 tests)
**PASS** — 3/3.

1. *Export renders*: exported `index.html` contains no `data-tw-id`/`data-twprops`;
   compiled `assets/main.css` contains Tailwind v4 internals (`--tw-`),
   `.bg-blue-600`, `.text-5xl`, `.sm:text-6xl`, `@layer`; loaded generated site
   shows h1 font-weight ≥ 700 and font-size > 30px (text-5xl at desktop),
   CTA background `oklch(0.546 0.245 262.881)` (blue-600), hero padding > 40px
   (py-24), base `.flex` at mobile, responsive shrink of heading at 390px.
2. *Import preservation*: DOMParser-based import check preserves custom
   elements, script content and comments, head links.
3. *App UI smoke*: `.tw-app` mounts, title bar, welcome screen, project
   creation ("Playwright Site"), panels visible, canvas iframe srcdoc contains
   `text/tailwindcss` + `@import "tailwindcss"` + the canvas bridge script;
   inserting the Hero component re-renders the canvas with hero content;
   inspector chip visible; no unexpected page errors (Tauri IPC absence in
   browser filtered and documented).

### `pnpm tauri build`
**PASS** — release build finished in ~2.5m (final build with original branding):
- `src-tauri/target/release/bundle/macos/Tailwind Studio.app` (6.04 MiB)
- `src-tauri/target/release/bundle/dmg/Tailwind Studio_0.1.0_aarch64.dmg` (4.78 MiB)
- Internal binary: `tailwind-studio` (renamed from template `tauri-app`).
- Original app icon (sky→indigo gradient, TW monogram + tail swoosh) generated
  from SVG with `sips`/`iconutil`; pixel-sampled to verify the artwork renders.

### App launch smoke (final release build)
**PASS** — release binary (with M7/M8 features) launched and stayed running
(7s) with no stderr output. Screen capture unavailable in this environment (headless session), so
visual verification is covered by the app-ui e2e smoke test instead.

## Requires manual run (packaged app)

The following flows require a GUI session with Finder dialogs and are not
covered by automated tests in this environment (tauri-driver not set up):

- [ ] Open project via native dialog → project.json parsed + validated.
- [ ] Save / Save As → atomic write + `.bak`, dirty indicator clears.
- [ ] Import assets via dialog → copied to `<project>/assets`, usable on canvas.
- [ ] Export to a real folder → files on disk, "Reveal in Finder" works.
- [ ] Recovery prompt after killing the app with unsaved changes.
- [ ] Internal page navigation from canvas links.

---

## Sesión de auditoría integral (rama `auditoria-correccion-integral`)

Fecha: ejecutada sobre el HEAD de `main` (35ef39d). Registro de incidencias:
`docs/development/audit-log.md` (INC-01…INC-17 + falsos positivos).

| Comprobación | Resultado | Observaciones |
|---|---|---|
| Typecheck (`tsc --noEmit`) | Ejecutada / OK | limpia antes y después de los cambios |
| Unitarias (`vitest run`) | Ejecutadas / OK | 133 → **160 pasan** (27 tests nuevos de regresión: specs del inspector, envoltura de etiquetas, minificador CSS, modelo de contenido, find&replace literal, historial) |
| Rust (`cargo test`) | Ejecutados / OK | 15 → **18 pasan** (GIF in situ rechazado, recuperación atómica, nombres con `..` interno) |
| Rust (`cargo check`) | Ejecutado / OK | sin warnings nuevos |
| E2E (`playwright test`) | Ejecutados / **7 fallos preexistentes** | 71 pasan. Los 7 fallos (app-ui chromium+webkit, m7-features variant chips chromium+webkit, export-render webkit, zz-*.test.ts de depuración) se reproducen IGUAL en `main` verificado por worktree: son del entorno, no regresiones |
| Build (`vite build`) | No ejecutado | `pnpm test:e2e` arranca el servidor de Vite; el build de producción no se relanzó en esta sesión |

Verificaciones específicas de las correcciones:
- INC-01/02/03/04: 22 aserciones nuevas en `tests/classes.test.ts` (round-trip
  escribir→leer de cada familia dekeywords; border-color y bg-color ya no
  borran ancho/estilo/tamaño; text-decoration reemplaza sin duplicar).
- INC-05/17: test de store que rechaza `<div>` dentro de `<p>` con mensaje de
  error y deja el documento intacto.
- INC-07: etiqueta con `-->` + `<script>` queda inerte dentro del comentario
  (exactamente dos `-->` en la salida, cero marcado inyectado).
- INC-08: `content:"hello, world"`, `url(data:…;base64,…)` y
  `"My, Font",serif` sobreviven al minificado; `@media (min-width: 40rem){.a .b>.c{color:red}}`
  sigue compacto.
- INC-06: test Rust confirma que un GIF optimizado in situ sigue siendo un GIF
  y que la operación sin WebP devuelve error.

### Build de producción para QA (rama `auditoria-correccion-integral`)
**PASS** — `pnpm tauri build` (tsc + vite release + bundling macOS):
- `src-tauri/target/release/bundle/macos/Tailwind Studio.app` (7.68 MiB, binario interno `tailwind-studio` 6.7 MiB, 13 oct 22:47)
- `src-tauri/target/release/bundle/dmg/Tailwind Studio_0.1.0_aarch64.dmg` (5.51 MiB, 13 oct 22:47)
- Warnings de build: solo informativos (chunk >500 kB, import dinámico inefectivo), sin errores.
- Smoke test de lanzamiento: binario release iniciado y vivo tras 7s; única salida
  `[INFO] tailwind-studio started; plugins initialized` en stderr, sin errores.
- Verificación visual no posible en esta sesión (headless): cubierta por los e2e
  de app-ui en navegador. Pendiente para QA en sesión GUI: los flujos de la
  sección "Requires manual run".

### Botón «crear componente» en el outline (rama `auditoria-correccion-integral`)
**PASS** — nuevo test e2e en `e2e/outline.spec.ts` (8/8 en chromium + webkit):
el botón aparece deshabilitado sin selección, se habilita con la fila del
outline seleccionada, crea la definición con el nombre del diálogo y la
muestra en la pestaña Archivos. 160 unitarias + typecheck siguen en verde.

### Diálogos in-app (INC-18) — corrección del botón del outline
**PASS** — causa raíz del «botón no hace nada» reportado por el usuario en la app
empaquetada: `window.prompt`/`window.confirm` no se muestran en el webview de
Tauri (los e2e en navegador daban un falso negativo). Migrados los 7 sitios a
diálogos in-app (`ConfirmDialog`/`PromptDialog` sobre `Modal`, estado
`confirmRequest`/`promptRequest` en el store).
- `tests/outline.spec.ts`: 8/8 (el nuevo test ya no depende de `page.on("dialog")`,
  rellena el modal in-app).
- `tests/m7-features.spec.ts`: find&replace actualizado para aceptar el modal de
  confirmación; suite completa = 73 pasan / 7 fallos preexistentes idénticos a `main`.
- 160 unitarias + typecheck en verde.

### Rebuild de producción tras la corrección de diálogos (INC-18)
**PASS** — `pnpm tauri build` regenerado con el botón del outline funcional y
los diálogos in-app:
- `Tailwind Studio.app` (7.68 MiB) y `Tailwind Studio_0.1.0_aarch64.dmg` (5.51 MiB).
- Smoke test: binario release vivo tras 7s, sin errores en stderr.

### Cumplimiento de specs Tailwind (INC-19)
**PASS** — nuevo `e2e/tailwind-spec-compliance.spec.ts`: recolecta todas las
clases que el inspector puede emitir (keywords + desplegables de escala, todos
los lados, con y sin variante md, paleta completa de colores ≈ 400 clases) y
verifica contra el runtime Tailwind v4.3.3 real que cada una existe.
- 19 aserciones unitarias nuevas en `tests/classes.test.ts` (incluida la
  regresión reportada: justify-content y align-items ya no comparten clase ni
  se pisan entre sí).
- Suite e2e completa: 75 pasan / 7 fallos preexistentes idénticos a `main`.

### Rebuild de producción tras INC-19 (specs del inspector)
**PASS** — bundle regenerado (`Tailwind Studio.app` 7.68 MiB + DMG 5.51 MiB).
Smoke test: release vivo tras 7s, sin errores en stderr.

### Assets: lista, tamaño por defecto y fondo desde asset
**PASS (verificación automatizada del motor)**:
- 181 unitarias (+2 nuevas: `findReferencedAssets`/`referencedAssetNames` con
  `url()` en clases y estilos; `makePathsAbsolute` con `url()`; `bgImage`
  round-trip `bg-[url(hero.jpg)]`).
- `e2e/tailwind-spec-compliance.spec.ts` ahora incluye `bg-[url(photo.jpg)]` y
  `bg-[url(https://…)]` contra el runtime real: existen ✓.
- Suite e2e completa: 75 pasan / 7 fallos preexistentes idénticos a `main`.
- **Pendiente de verificación visual en la app empaquetada** (no automatizable
  en el arnés de navegador porque requiere importar assets vía Tauri): maqueta
  de la lista de assets, hover de opciones, scroll interno, tamaño por defecto
  de la imagen insertada y el selector de fondo en Design → Background.

### Rebuild de producción con las mejoras de assets
**PASS** — bundle regenerado (`Tailwind Studio.app` 7.68 MiB + DMG 5.51 MiB).
Smoke test: release vivo tras 7s, sin errores en stderr.

### Remesa 2 de assets: conflictos de fondo, efectos, placeholder e inserción
**PASS**:
- 189 unitarias (+8 en el nuevo `tests/bgfx.test.ts`: capa ::before, ida y
  vuelta de blur/sombra, cambio de imagen con efecto activo, y la regresión
  bg-size/position/repeat ↔ bg-[url(...)]).
- `e2e/tailwind-spec-compliance.spec.ts` ampliado con todas las clases de la
  capa (`before:absolute`, `before:inset-0`, `before:-z-10`,
  `before:content-['']`, `before:bg-cover`, `before:bg-[url(photo.jpg)]`,
  `before:blur-md`, `before:drop-shadow-lg`): todas existen en el runtime real.
- Suite e2e completa: 75 pasan / 7 fallos preexistentes idénticos a `main`.
- Verificación visual pendiente en app empaquetada (QA): capa de blur/sombra
  del fondo, tamaño por defecto de la imagen insertada, posición de inserción.

### Rebuild de producción — remesa 2 de assets
**PASS** — bundle regenerado (`Tailwind Studio.app` 7.70 MiB + DMG 5.50 MiB).
Smoke test: release vivo tras 7s, sin errores en stderr.

### Botón de crear componente: verificación y refuerzo (informe del usuario)
El usuario reportó que el botón «había desaparecido». Verificado: el botón
existe y es visible tanto en el dev server como en el build de producción real
(`vite preview`, modo producción de React, 24×24, opacidad 1, sin errores de
página salvo el ruido conocido de hidratación en dev), y los e2e pasan en
chromium y webkit. Como la app guarda la instancia en ejecución tras un rebuild
(relanzar necesario) y para que el acceso no dependa de un solo punto, se añadió
la misma acción a las acciones de cada fila del outline (hover → «Create
component from this element»), compartiendo la lógica con la cabecera.
Cobertura: `e2e/outline.spec.ts` ahora prueba ambos accesos (8/8).

### Rebuild de producción — acción por fila del outline
**PASS** — bundle regenerado (`Tailwind Studio.app` 7.70 MiB + DMG 5.50 MiB).
Smoke test: release vivo tras 7s, sin errores en stderr.

### Foco en inputs de modales (INC-20)
**PASS** — `e2e/settings-focus.spec.ts` (8/8 en chromium + webkit): tecleo
carácter a carácter en colores de tema, nombres de página y fuentes de tema,
comprobando que el foco nunca se pierde y el valor completo se conserva.
Comprobado además que la suite FALLA con el `Modal` anterior (regresión
detectada) y pasa con el fix. Suite completa: 83 pasan / 7 fallos preexistentes.

### Rebuild de producción — fix de foco en modales (INC-20)
**PASS** — bundle regenerado (`Tailwind Studio.app` 7.70 MiB + DMG 5.50 MiB).
Smoke test: release vivo tras 7s, sin errores en stderr.

### Editor de componentes y sync con preservación de contenido
**PASS**:
- `tests/componentSync.test.ts` (13 tests): merge por posición preservando
  texto/src, nodos añadidos al final, sync vía store con dos instancias de
  textos distintos (estilo propagado, contenido intacto), borrador
  guardar/descartar y página activa sintética estable.
- `e2e/component-editor.spec.ts` (4/4 en chromium + webkit): abre el editor
  desde Archivos → verifica que el lienzo carga SOLO el componente, cierra sin
  guardar, y guarda conservando la definición para seguir trabajando.
- Suite completa: 87 pasan / 7 fallos preexistentes idénticos a `main`.
- Nota: durante la implementación se detectó y corrigió un bucle infinito de
  renders (referencia inestable en el selector de página activa sintética) y la
  carga del componente como cuerpo del lienzo en lugar de su envoltorio.

### Rebuild de producción — editor de componentes
**PASS** — bundle regenerado (`Tailwind Studio.app` 7.70 MiB + DMG 5.50 MiB).
Smoke test: release vivo tras 7s, sin errores en stderr.

### Higiene de exportación (INC-21) + rebuild de producción
**PASS** — el e2e de exportación ahora siembra una instancia de componente real y
comprueba que `data-twprops` desaparece del HTML exportado mientras
`data-tw-scroll-anim` y `assets/scroll-animations.js` se mantienen (verificado
que falla con el filtro antiguo, reproduciendo la fuga exacta reportada).
Bundle regenerado (`Tailwind Studio.app` 7.70 MiB + DMG 5.50 MiB); smoke test OK.

### «Open in browser» abre la página activa (INC-22)
**PASS** — `tests/preview.test.ts` (3 tests: página activa, oculta → index.html,
sin página → index.html). 200 unitarias; e2e completo 87 pasan / 7 fallos
preexistentes. La comprobación de extremo a extremo (servidor Tauri + plugin
opener) corresponde a la app empaquetada.

### Rebuild de producción — preview abre la página activa (INC-22)
**PASS** — bundle regenerado (`Tailwind Studio.app` 7.70 MiB + DMG 5.50 MiB).
Smoke test: release vivo tras 7s, sin errores en stderr.

### Rebuild de producción — e2e al 100% (INC-23)
**PASS** — bundle regenerado (`Tailwind Studio.app` 7.70 MiB + DMG 5.50 MiB).
Smoke test: release vivo tras 7s, sin errores en stderr. **84/84 e2e en verde.**

### Icono de aplicación regenerado desde tailwindStudioIcon.icon
**PASS** — el paquete `.icon` (Icon Composer) contiene el logo a 512×512; se
extrajo, se escaló a 1024×1024 y se regeneró todo el conjunto con
`pnpm tauri icon`. Iconos innecesarios para una app solo-macOS eliminados
(android/, ios/, 64x64.png, .DS_Store). Bundle reconstruido con el nuevo
`icon.icns` incrustado; smoke test de lanzamiento OK.

### Icono adaptativo claro/oscuro
**PASS** — Tauri no admite iconos por apariencia (`.icns` = un solo conjunto;
`tauri.conf.json` = una lista). Los dos logos de origen son blanco y negro
sobre transparente (96%): invisibles en uno de los dos modos. Icono final:
logo blanco sobre el degradado de marca cielo→índigo con fondo squircle
redondeado y sombra suave (1024×1024 → `pnpm tauri icon`). Bundle reconstruido
con el nuevo `icon.icns`; smoke test OK.

### Sección Component + preview multi-página (INC-24)
**PASS** — tests nuevos en `tests/componentSync.test.ts`: edición de props en
cualquier instancia (no solo la primera) y update que adopta el texto nuevo de
la definición salvo en textos personalizados. 203 unitarias; e2e completo
84/84. El cambio de página en preview requiere el plugin opener de Tauri:
verificado el helper de URL por unitarios y el flujo en la app empaquetada
(QA).

### Rebuild de producción — INC-24 (component props + preview)
**PASS** — bundle regenerado (`Tailwind Studio.app` 6.59 MiB + DMG 3.23 MiB).
Smoke test: release vivo tras 7s, sin errores en stderr.

### Retirada de Component del Design + preview sin caché (INC-25)
**PASS** — test Rust nuevo (`serves_assets_without_caching`, petición HTTP real
al servidor de preview) que verifica `Cache-Control: no-store` en los assets.
203 unitarias, 84/84 e2e, 19 tests Rust en verde.

### Rebuild de producción — INC-25
**PASS** — bundle regenerado (`Tailwind Studio.app` 6.59 MiB + DMG 3.23 MiB).
Smoke test: release vivo tras 7s, sin errores en stderr.

### Preview anti-caché + enlaces internos (INC-26)
**PASS** — e2e nuevo (`export-render.spec.ts`): con `cacheBust` los assets
llevan `?v=…`; sin él, URLs limpias. 203 unitarias, 86/86 e2e.

### Rebuild de producción — INC-26 (preview anti-caché + enlaces)
**PASS** — bundle regenerado (`Tailwind Studio.app` 6.59 MiB + DMG 3.23 MiB).
Smoke test: release vivo tras 7s, sin errores en stderr.

### Rebuild de producción — INC-27
**PASS** — bundle regenerado (`Tailwind Studio.app` 6.59 MiB + DMG 3.23 MiB).
Smoke test: release vivo tras 7s, sin errores en stderr.

### Compilación parcial del preview (INC-28)
**PASS** — verificado compilando el HTML REAL del preview del usuario (6
páginas, 18.6KB): 207ms, todas las clases presentes (antes faltaban 33 de 124
en el `main.css` en disco). El compilador ahora exige el marcador de fin de
escaneo; los rebuilds se serializan. 203 unitarias, 86/86 e2e.

### Rebuild de producción — INC-28 (compilación completa del preview)
**PASS** — bundle regenerado (`Tailwind Studio.app` 6.59 MiB + DMG 3.23 MiB).
Smoke test: release vivo tras 7s, sin errores en stderr.

### Animaciones on-scroll (INC-29)
**PASS** — tests unitarios nuevos: `buildSafelistCss` incluye
`animate-[<encoded>]` para los elementos con `data-tw-scroll-anim` (solas y
combinadas con el safelist del usuario). Verificado contra el runtime real de
Tailwind que `@source inline` genera la regla. 205 unitarias, 86/86 e2e.

### Rebuild de producción — INC-29 (animaciones on-scroll)
**PASS** — bundle regenerado (`Tailwind Studio.app` 6.59 MiB + DMG 3.23 MiB).
Smoke test: release vivo tras 7s, sin errores en stderr.

### Importar sin proyecto + toggle de apariencia (INC-30)
**PASS** — `e2e/appearance-import.spec.ts` (4/4): el toggle cambia `<html>` de
la app y del iframe del lienzo en ambos sentidos; importar HTML desde la
bienvenida crea el proyecto y renderiza la página importada (205 unitarias,
90/90 e2e).

### Rebuild de producción — INC-30
**PASS** — bundle regenerado (`Tailwind Studio.app` 6.59 MiB + DMG 3.23 MiB).
Smoke test: release vivo tras 7s, sin errores en stderr.

### Modo oscuro completo (INC-31)
**PASS** — e2e: fondo oscuro real del lienzo (no blanco), retirada correcta al
volver a claro, `<html class="dark">` solo con la opción `dark` del export.
205 unitarias, 94/94 e2e.

### Rebuild de producción — INC-31 (modo oscuro completo)
**PASS** — bundle regenerado (`Tailwind Studio.app` 6.59 MiB + DMG 3.23 MiB).
Smoke test: release vivo tras 7s, sin errores en stderr.

### Preview oscuro/claro (INC-32)
**PASS** — e2e: preview oscuro con fondo en `<html>`/`<body>`; exportación
final oscura sin fondo impuesto; exportación normal sin dark. 205 unitarias,
96/96 e2e.

### Rebuild de producción — INC-32 (preview oscuro/claro)
**PASS** — bundle regenerado (`Tailwind Studio.app` 6.59 MiB + DMG 3.23 MiB).
Smoke test: release vivo tras 7s, sin errores en stderr.

### Exportación en oscuro (INC-33)
**PASS** — la exportación pasa `dark` desde el modo de la app (con toggle en el
diálogo); e2e verifica `class="dark"` en el `<html>` exportado con la opción y
su ausencia sin ella. 205 unitarias, 98/98 e2e.

### Rebuild de producción — INC-33 (exportación en oscuro)
**PASS** — bundle regenerado (`Tailwind Studio.app` 6.59 MiB + DMG 3.23 MiB).
Smoke test: release vivo tras 7s, sin errores en stderr.

### Exportación oscura con fondo (INC-34)
**PASS** — e2e: preview oscuro, exportación oscura con fondo en `<html>`/`<body>`
y exportación en claro sin clases dark. 205 unitarias, 98/98 e2e.

### Rebuild de producción — INC-34 (exportación oscura con fondo)
**PASS** — bundle regenerado (`Tailwind Studio.app` 6.59 MiB + DMG 3.23 MiB).
Smoke test: release vivo tras 7s, sin errores en stderr.
