# Implementation Status

Status values: Not researched / Researched / Planned / In progress /
Implemented / Tested / Verified / Blocked / Deferred.

Last updated: 2026-10-14 (all 3 user-requested tiers; 133 unit / 47 e2e / 15 Rust tests green).

## Milestones

| Milestone | Status | Notes |
|---|---|---|
| M0 Research & architecture | **Verified** | docs/research/* complete; ADRs written |
| M1 Native app shell | **Verified** | menus, panels, theme, device presets, zoom; app launches (smoke-tested) |
| M2 Document model & canvas | **Verified** | 63 unit tests + UI e2e flow |
| M3 Tailwind styling engine | **Verified** | spec table + inspector + class tests |
| M4 Projects & code editor | **Implemented** | persistence logic unit-tested; Tauri IPC path exercised via release binary launch (manual QA recommended) |
| M5 Components | **Verified** | definition/instance/sync/detach tests |
| M6 Import, preview, export | **Tested** | export+compile+render e2e green; import unit-tested; full desktop import/export flow needs manual QA in the packaged app |
| M7 Advanced editing | **Tested** | resize handles, spacing drag handles + Pad/Mar, issues checker, command palette, favorites, project browser + asset rename, preview mode, export extras, link picker + dead links, page templates, group/peer variants, scroll animations, .twcomp files, box-model overlay, find & replace, asset optimization, shortcuts dialog, Google Fonts browser, live browser preview |
| M8 Hardening & release | **Tested** | Rust security unit tests (8), perf benchmark guards (5), full release build |

## Feature detail (highlights)

### Verified (acceptance criteria + executed tests)
- HTML→IR parse with lossless-ish round-trip (scripts/comments/custom elements
  preserved; script content not HTML-parsed).
- IR→HTML serialization, indentation rules, void/raw/inline handling,
  `data-tw-*` stripping at export.
- Tree ops: insert/move/remove/duplicate/wrap/unwrap/reorder with content
  model validation (p/ul/tr/table/dl constraints, cycle prevention).
- Class engine: variant parsing (incl. arbitrary values with colons),
  conflict domain checks, sides expansion, keyword/text- family disambiguation,
  unknown class preservation, breakpoints, clear semantics.
- History: transactions, coalescing, no-op dropping, undo/redo.
- Project: creation, validation, repair, migration, theme CSS, safelist.
- Store flows: insert component, undo/redo, component lifecycle
  (create/instance/sync/detach), applyPageHtml round-trip.
- Import: page creation with home detection, unresolved ref reporting,
  local-ref collection (external URLs skipped).
- E2E: export produces static site; Tailwind v4 compiles (`--tw-` internals,
  `.bg-blue-600`, `.text-5xl`, `.sm:text-6xl`); generated site renders with
  computed styles (oklch colors, font size/weight, padding); responsive
  variant applies at desktop and not at mobile; no editor ids leak.
- E2E UI smoke: shell renders, project creation, component insert, canvas
  re-render with Tailwind runtime, no unexpected runtime errors.

### Implemented (not yet end-to-end verified inside the packaged app)
- Project open/save/save-as through Tauri commands (atomic write + .bak).
- Asset import/preview/delete (reference-aware).
- Recovery snapshots + restore prompt.
- Export dialog (destination, minify, referenced-only assets, reveal in Finder).
- Import dialog (folder with asset copy + reference rewrite; paste HTML).
- Canvas interactive editing: click select, hover, alt+parent, multi-select,
  dblclick inline text edit, library drag-drop with drop indicator, link
  interception (internal page navigation), scroll sync.
- Outline: select, drag move, search, labels, badges (component/locked).
- Code panel: HTML/CSS/JS with explicit Apply.
- Settings: theme colors/fonts, Google Fonts, safelist, entry CSS, global
  CSS/JS, pages management.
- Autosave (20s) + dirty tracking + status reporting.

### Verified in Milestone 7 (2026-10-13)

- **Check for Issues** (13 unit tests): missing/empty alt, empty links and
  buttons, duplicate ids, heading hierarchy jumps, multiple/missing h1,
  unlabelled form controls, inline styles, aria checks; runs per project
  page, skips hidden pages, click-to-navigate.
- **Command palette** (Cmd+K): fuzzy search over ~75 commands + all library
  components; keyboard navigation.
- **Favorites**: star any library component; persisted to localStorage.
- **Project browser (Files panel)**: pages (add/duplicate/delete/homepage),
  assets (import/thumbnail/rename-with-reference-rewrite/delete/insert),
  components (insert/update-all/delete), issues summary.
- **Asset rename**: verifies no collisions, sanitizes names (no traversal),
  rewrites references across all pages + CSS, invalidates cache.
- **Preview mode**: links navigate internal pages, page JS runs, editing
  paused; canvas bridge guards selection/text commits while previewing.
- **Resize handles**: drag or arrow-key resize on media/sized elements;
  writes w-/h- utilities with coalesced history (one undo per drag).
- **Export extras**: `exportLabels` (comments), `absolutePaths`
  (root-absolute URLs), `websiteUrl` → sitemap.xml + robots.txt; minification
  verified in e2e.
- **Security (Rust)**: 18 unit tests covering path validation, traversal
  rejection, scope confinement, export entry validation (incl. symlink
  escape), sanitization, atomic writes, atomic recovery snapshots and
  format-guarded image optimization.
- **Performance guards**: 1500+ element documents serialize in ~2ms, reparse
  ~30ms, history ops ~6ms.

### Known gaps (tracked, not faked)
- Margin/padding drag handles on the canvas → deferred (inspector + variants
  cover the same ground).
- Panel rearrangement between left/right sidebars → deferred.
- Preview is a static build (no live-reload-on-save server yet — re-click "Open in browser" after edits).
- Group/peer variant one-click editing → add `group`/`peer` marker class then
  use variant chips.
- Margin/padding drag handles → **implemented** (selection edges + Pad/Mar mode).
- Element resize handles → **implemented** (media + sized elements).
- JS Tailwind plugins → unsupported (compiler runs in WebKit).
- SASS → unsupported.
- Animations panel, check-for-issues audit, image optimization, sitemap,
  export scripts, favorites, cross-project component files → deferred.
- tauri-driver automation of the packaged app → not set up; e2e uses the
  browser harness + Playwright instead.

- **Foco en diálogos (INC-20)**: el `Modal` ya no roba el foco en cada render
  (el listener de Escape usa una ref; el foco solo al montar), lo que impedía
  escribir en Project settings tras la primera letra. Editar tokens de color o
  de fuente tampoco los reordena al final de la lista. Cubierto por
  `e2e/settings-focus.spec.ts` (verificado: falla sin el fix).

### Peticiones de usuario sobre assets y fondos (rama `auditoria-correccion-integral`)
- **Lista de assets rediseñada**: filas verticales con miniatura pequeña a la
  izquierda y nombre a la derecha; las opciones (optimizar, insertar, renombrar,
  borrar) se muestran DEBAJO de la fila al hacer hover o con foco de teclado;
  la lista hace scroll vertical por sí sola (`max-height` + `overscroll-behavior`)
  para no desbordar el panel.
- **Tamaño por defecto al insertar imagen**: `<img … class="h-auto w-full max-w-md">`
  (antes se insertaba sin tamaño y quedaba invisible hasta redimensionarla).
- **Correcciones de la remesa de assets**:
  - `bg-size/position/repeat` ya **no borran** la imagen de fondo al cambiar
    (comparten el prefijo `bg-` con `bg-[url(...)]`; ahora las specs declaran
    `rejectBase`). Cubierto por test unitario.
  - **Efectos solo para el fondo**: nuevo control «Background Effects» en
    Background (blur sm–xl, shadow sm–lg). La imagen se renderiza en una capa
    `::before` (`before:*` de Tailwind, verificado contra el runtime real) y el
    filtro se aplica solo a esa capa, nunca al contenido. Aparece cuando hay
    imagen de fondo; sin imagen muestra el aviso.
  - **Placeholder roto al insertar imagen**: el lienzo ahora recompone el body
    cuando la caché de data-URLs de assets se lena (`assetsReady` en las
    dependencias), en lugar de esperar a la siguiente edición.
  - **Insertar asset en la selección**: «Insert as image» ya no fuerza el final
    del body; usa la selección actual (mismo criterio que la biblioteca).
- **Imagen de fondo desde assets**: nueva propiedad «Background Image» en la
  sección Background del inspector; escribe `bg-[url(<asset>)]` con selector de
  los assets de imagen del proyecto. El lienzo incrusta el asset como data URL
  (`inlineAssetUrls` ahora también reescribe `url(...)`), la exportación copia el
  asset referenciado desde clases/estilos (`findReferencedAssets`,
  `referencedAssetNames`, `makePathsAbsolute` ampliados) y el test de
  cumplimiento verifica `bg-[url(...)]` contra el runtime real de Tailwind.

- **Previsualización en navegador (INC-22)**: «Open in browser» abre ahora la
  página ACTIVA (no siempre index.html). Si la activa está oculta y no se
  exporta, cae a la portada en lugar de un 404. Helper puro `previewStartUrl`
  con tests unitarios.
- **Sección Component retirada del Design (INC-25)**: a petición del usuario,
  las opciones de componente ya no están en el inspector; se gestionan desde
  Archivos y el editor dedicado.
- **Preview anti-caché (INC-26)**: las cabeceras no-store no invalidan cachés
  previos del navegador; ahora cada rebuild de preview versiona las URLs de
  los assets (`?v=<timestamp>`), así la recarga en vivo siempre descarga el
  CSS/JS nuevos. Exportación normal sin cambios. El handler de enlaces internos
  también acepta el slug del nombre de la página y lista las páginas
  disponibles cuando no encuentra el destino.
- **Preview sin caché (INC-25)**: el servidor local de preview ahora envía
  `Cache-Control: no-store` en TODOS los recursos (antes solo en /__version):
  el navegador cacheaba el CSS y la recarga en vivo mostraba estilos antiguos.
  Los fallos de rebuild ya no son silenciosos (avisan en la barra de estado).
- **Sección Component + preview (INC-24)**: editar un prop funciona en
  CUALQUIER instancia (se resolvía por ids de la definición, que no coinciden
  con los de las instancias clonadas); «Update instances» propaga también el
  texto nuevo de la definición salvo en los textos que la instancia haya
  personalizado; «Open in browser» con el servidor levantado ya no lo reinicia,
  solo abre la página activa. Invariante del store: nuevo/abrir proyecto cierra
  el borrador de componentes.
- **Exportación oscura completa (INC-34)**: la exportación en oscuro incluye
  también el fondo de página (`dark:bg-gray-950`), y `exportProject` respeta la
  opción explícita en lugar de recalcularla.
- **Exportación en oscuro (INC-33)**: la exportación respeta el modo de la app
  y el diálogo de exportación incluye un toggle «Export in dark mode»
  (`class="dark"` en `<html>`); la exportación final sigue sin imponer fondo.
- **Preview oscuro/claro (INC-32)**: los builds de preview llevan el fondo
  oscuro en `<html>`/`<body>` (`darkBackground`, solo en previews) y cambiar el
  modo en el editor reconstruye el preview para pasar de oscuro a claro.
- **Modo oscuro completo (INC-31)**: el lienzo ya no se ve blanco en oscuro
  (`dark:bg-gray-950` en `<html>`/`<body>` del documento de edición), lienzo y
  app arrancan en el mismo modo, y el preview del navegador recibe
  `<html class="dark">` vía `ExportOptions.dark` (la exportación normal sigue
  sin forzarlo). El cambio de modo regenera el documento del lienzo.
- **Importar sin proyecto + toggle de apariencia (INC-30)**: importar HTML
  (plano o carpeta) desde la bienvenida ya no exige crear proyecto antes —lo
  crea a partir del sitio importado—. El toggle claro/oscuro del toolbar ahora
  cambia la app ADEMÁS del preview del lienzo (antes solo afectaba al lienzo).
- **Animaciones on-scroll (INC-29)**: la clase `animate-[…]` de los elementos
  con `data-tw-scroll-anim` se añadía solo en tiempo de ejecución, así que
  Tailwind no la compilaba y la animación no se veía en preview/export.
  Ahora `buildSafelistCss` incluye esas clases en el `@source inline()`.
- **Compilación completa del preview (INC-28)**: diagnosticado sobre el
  `.preview` real del usuario (33 de 124 clases missing, botones en blanco):
  la compilación podía resolver a mitad de escaneo y devolver una hoja parcial.
  Ahora hay un marcador de fin de escaneo (`bg-[#010203]`) y los rebuilds del
  preview se encadenan para no escribir el directorio a medias.
- **Higiene de exportación (INC-21)**: `data-twprops` (con todo el texto de los
  props) ya no se filtra al exportar — el filtro por prefijo `data-tw-` no lo
  cubría porque no lleva guión. Ahora hay un conjunto explícito de atributos de
  editor (`data-tw-id`, `data-twprops`, `data-canvas`) compartido por el
  serializador HTML y el de React; de paso se corrigió que
  `data-tw-scroll-anim` se borraba en la exportación, rompiendo el contrato del
  runtime de animaciones. El arnés de exportación siembra ahora una instancia
  real para que la comprobación no sea vacua.

### Editor de componentes + sync que preserva contenido (petición del usuario)
- **Editor dedicado**: desde Archivos → Components, cada definición tiene ahora
  botón **Edit** (lápiz). Abre una pantalla completa que carga SOLO ese
  componente, con biblioteca, outline, lienzo e inspector completos. Los cambios
  viven en un borrador: **Save & close** los guarda en la definición,
  **Close without saving** los descarta; desde el editor también puedes
  **Update instances** y **Export component** (.twcomp individual).
- **Sincronización por estilo**: al actualizar instancias se propaga estructura
  y estilo de la definición preservando el CONTENIDO de cada instancia (textos e
  imágenes). Los props solo se reaplican si la instancia los personalizó (antes
  los props por defecto pisaban el texto de cada instancia).
- **Bugs encontrados y corregidos durante la implementación**:
  - La página activa sintética devolvía una referencia nueva en cada render →
    bucle infinito de React (#185). Ahora se memoriza por identidad del
    borrador.
  - El borrador se cargaba ComoBody del lienzo, perdiendo el envoltorio del
    componente: ahora el borrador es un documento completo y al guardar se
    extrae el elemento raíz.
- Tests: 13 nuevos unitarios (merge, sync con dos instancias, borrador
  guardar/descartar, página activa) + 4 e2e del editor (chromium + webkit).

### Correcciones de la auditoría (rama `auditoria-correccion-integral`)
Registro completo de incidencias en `docs/development/audit-log.md`.
- **Inspector**: 13 controles de palabras clave emitían clases Tailwind
  inválidas (`pointer`, `ease-*` ausente, `bg-linear-*` ausente…);
  Text Decoration generaba `underline-underline`; Border Color borraba ancho y
  estilo del borde; Background Color borraba tamaño/posición/repetición.
  Corregido con `prefixMap`/`matchBase` correctos y 27 tests de regresión.
- **Editor**: insertar/pegar/soltar ya no crea HTML inválido (modelo de
  contenido validado con mensaje de error). Exportar con la portada oculta
  ahora genera index.html con aviso. Etiquetas de elemento ya no pueden
  inyectar marcado en los comentarios de exportación. `minifyCss` respeta
  cadenas y `url()`.
- **Nativo**: «Optimize» rechaza GIF/WebP/AVIF in situ (corrompía el codec);
  recuperación atómica; el servidor de previsualización deja de rechazar
  nombres legítimos con `..` interno; exportación blindada contra symlinks.
- **App**: Cerrar con cambios sin guardar pide confirmación; sin fuga de blob
  URLs en el lienzo.
- **Cumplimiento Tailwind (INC-19)**: todas las familias de keywords del
  inspector emiten ahora utilidades válidas de Tailwind v4 (justify-*/items-*,
  flex-*/grow-*/shrink-*, font-*, text-wrap, blur-*, max-w-none, aspect-16/9,
  aspect-[4], border=1px…); valores inexistentes retirados de los desplegables
  (w-none, max-w-auto, gap-auto, rounded-px, aspect-4). Guardia permanente:
  `e2e/tailwind-spec-compliance.spec.ts` contra el runtime real.
- **Outline**: botón «+» junto al buscador para crear un componente reutilizable
  con la selección actual (deshabilitado sin selección; nombre por defecto =
  etiqueta del elemento; confirmación por `prompt` como la paleta de comandos).
  Además, la misma acción está disponible en las acciones de cada fila del
  outline (hover sobre la fila, junto a reordenar/duplicar/borrar), para que
  nunca dependa de un único punto de entrada. Ambos caminos comparten
  `requestCreateComponent` y el diálogo in-app. Cubierto por e2e (8/8 en
  `e2e/outline.spec.ts`, incluido el botón de fila).
