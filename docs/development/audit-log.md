# Registro de incidencias — auditoría integral (rama `auditoria-correccion-integral`)

Metodología: cada incidencia se clasifica como **Confirmada** (evidencia en código o
prueba reproducible), **Probable** (indicios sólidos sin verificación concluyente),
**Falso positivo** o **No concluyente**. Prioridades P0–P3. Una incidencia solo pasa a
「Corregida」 con typecheck + tests en verde.

Línea base verificada antes de tocar código: `pnpm typecheck` limpio,
`pnpm test` 133/133 OK, `cargo check` OK (Rust).

Estado de los e2e en este entorno (verificado comparando con `main` en un
worktree): 71 pasan y 7 fallan DE FORMEA PREEXISTENTE (app-ui en chromium y
webkit, m7-features «variant chips» en ambos, export-render en webkit y los
ficheros de depuración `zz-*.test.ts`). No son regresiones de esta auditoría.

---

## P1 — Alta

### INC-01 · Los controles de inspector con palabras clave generan clases Tailwind inválidas
- **Estado:** Corregida (prueba reproducible: 10 de 11 probes fallaban antes).
- **Archivo:** `src/core/specs.ts` (familias sin `prefixMap` cuyas utilidades sí
  necesitan prefijo) + `src/core/inspector.ts` (`buildUtilityBase`).
- **Causa raíz:** `buildUtilityBase` devuelve el sufujo suelto cuando la spec no tiene
  `prefixMap`. Specs afectadas: `cursor` (→ `pointer`), `listStyle` (→ `none`),
  `whitespace`, `transitionTiming` (→ `in` en vez de `ease-in`), `bgGradient`
  (→ `to-t` en vez de `bg-linear-to-t`), `bgSize`, `bgPosition`, `bgRepeat`,
  `borderStyle`, `verticalAlign`, `objectFit`, `objectPosition`, `transition`
  (valor `none`).
- **Impacto:** el control existe, se puede usar y produce una clase que Tailwind no
  reconoce → el ajuste no tiene ningún efecto visual. Viola la regla del proyecto
  「todo control debe funcionar」.
- **Corrección:** dar `prefixMap: { all: "<prefijo>" }` a esas specs (misma mecánica
  que ya usa `overflow`), de modo que el sufujo se componga correctamente.

### INC-02 · Text Decoration genera `underline-underline` y no lee `underline`
- **Estado:** Corregida.
- **Archivo:** `src/core/specs.ts` (spec `textDecoration`).
- **Causa raíz:** la spec combina `prefixMap` por lado (`line → underline`) con
  keywords cuyo sufujo repite el prefijo; `buildUtilityBase` concatena
  prefijo + sufujo → `underline-underline`. Además `tokenBelongsToSpec` rechaza el
  token correcto `underline` (sufujo vacío en un lado distinto de "all"), así que el
  inspector tampoco muestra el valor actual.
- **Corrección:** eliminar `prefixMap`; usar keywords con sufujo = clase completa
  (`none → no-underline`, `underline → underline`, …). Desaparece el selector de lado.

### INC-03 · Border Color borra el ancho y el estilo del borde
- **Estado:** Corregida.
- **Archivo:** `src/core/specs.ts` (`borderColor.matchBase`).
- **Causa raíz:** `matchBase` acepta cualquier token `border-*` como color:
  `border-2` (ancho) y `border-solid` (estilo) 「pertenecen」 a la spec de color, y
  `writeProperty` elimina los tokens que pertenecen → cambiar el color destruye ancho
  y estilo. Además, al no comprobar primero los prefijos largos,
  `border-x-red-500` se lee como color `x-red-500`.
- **Corrección:** comprobar prefijos de más largo a más corto y excluir sufujos
  numéricos (anchos) y los sufujos de estilo (`solid|dashed|dotted|double|none`).

### INC-04 · Background Color borra tamaño/posición/repetición del fondo
- **Estado:** Corregida.
- **Archivo:** `src/core/specs.ts` (`bgColor.matchBase`).
- **Causa raíz:** misma familia que INC-03: `bg-cover`, `bg-center`, `bg-no-repeat`,
  `bg-fixed`… se interpretan como colores y se borran al aplicar un color.
- **Corrección:** excluir en `matchBase` los sufujos de size/position/repeat/attachment.

## P2 — Media

### INC-05 · El arrastrar-y-soltar puede crear HTML no válido
- **Estado:** Corregida (lectura de código; el validador `nestingViolation` existe
  pero la ruta de inserción no lo usaba).
- **Archivos:** `src/ui/Canvas.tsx` (`probeInsertation`/`dndTarget`),
  `src/state/store.ts` (`insertHtml`).
- **Causa raíz:** para posiciones before/after el probe devuelve `valid: true` sin
  mirar el contenido del padre efectivo; `insertNode` no valida. Soltar un componente
  junto a un `<li>` dentro de `<ul>` inserta un `<div>` huérfano en la lista.
- **Corrección:** validar la inserción contra el padre efectivo (biblioteca,
  componentes de usuario y pegar/insertar desde paleta) y mostrar el indicador
  inválido + mensaje de estado en lugar de insertar en silencio.

### INC-06 · 「Optimize」 corrompe GIF/WebP/AVIF (escribe JPEG con otra extensión)
- **Estado:** Corregida (lectura de `optimize_asset`; el botón está disponible para
  cualquier asset en el panel de archivos).
- **Archivo:** `src-tauri/src/lib.rs` (`optimize_asset`).
- **Causa raíz:** para formatos distintos de PNG se usa el encoder JPEG y se escribe
  sobre el archivo original (`target_path == path`): un `.gif` acaba conteniendo
  bytes JPEG.
- **Corrección:** solo PNG/JPEG se re-codifican in situ; otros formatos devuelven
  error aconsejando la conversión a WebP (que sí genera archivo nuevo).

### INC-07 · Inyección de marcado en exportaciones vía etiquetas de elemento
- **Estado:** Corregida.
- **Archivo:** `src/core/export.ts` (`wrapLabels`).
- **Causa raíz:** `node.label` se interpola sin sanear dentro de un comentario HTML
  `<!-- Start: X -->`; una etiqueta que contenga `-->` cierra el comentario e inyecta
  marcado en el sitio exportado. Las etiquetas viajan en los `.tws`/`.twcomp`
  compartibles.
- **Corrección:** colapsar any racha de 2+ guiones en la etiqueta antes de emitirla.

### INC-08 · `minifyCss` puede corromper valores con comillas/url()
- **Estado:** Corregida (la regex `\s*([{}:;,>~+])\s*` también actuaba dentro de
  cadenas y `url(...)`: `content: "a, b"` → `content:"a,b"`).
- **Archivo:** `src/core/export.ts` (`minifyCss`).
- **Corrección:** minificador con escáner que respeta cadenas, comentarios y
  paréntesis (`url()`, `calc()`, `@media`). Tests nuevos.

### INC-09 · Cerrar ventana con cambios sin guardar pierde el trabajo
- **Estado:** Corregida (menú Archivo → Cerrar).
- **Archivo:** `src/App.tsx` (caso `close-window`).
- **Causa raíz:** el menú Archivo → Cerrar cierra sin confirmación ni guardado; en un
  proyecto nunca guardado (`projectDir == null`) el autosave ni siquiera actúa, así
  que el trabajo se pierde sin posibilidad de recuperación.
- **Corrección:** confirmar (Guardar / Descartar / Cancelar) en el manejador del menú.
  Limitación conocida: el botón rojo nativo sigue cerrando directo (mitigación:
  autosave + diálogo de recuperación). Se documenta en known-limitations.

### INC-10 · Exportar con la página de inicio oculta puede no generar `index.html`
- **Estado:** Corregida (la UI permite ocultar cualquier página desde Ajustes;
  `exportProject` solo marcaba `isHome` si `homepageId` apuntaba a visible).
- **Archivo:** `src/core/export.ts`.
- **Corrección:** resolver la portada a la primera página visible cuando la
  configurada esté oculta, y avisar en el informe de exportación.

## P3 — Baja

### INC-11 · Fuga de blob URLs en el lienzo en modo previsualización
- **Estado:** Corregida. `src/ui/Canvas.tsx`.
- **Corrección:** revocar las anteriores en cada render completo y al desmontar.

### INC-12 · Buscar/Reemplazar interpreta `$1`, `$&`… en el texto de reemplazo
- **Estado:** Corregida. `replaceIn` usa función de reemplazo.

### INC-13 · `save_recovery` no es atómico
- **Estado:** Corregida. Escritura tmp + rename, igual que `write_text_file`.

### INC-14 · `resolve_preview_path` rechaza nombres legítimos con `..` interno
- **Estado:** Corregida. Comprobación por componentes (`.` / `..`).

### INC-15 · Rama muerta en `nestingViolation` para nodos de texto/comentario
- **Estado:** Corregida. Una sola salida documentada.

### INC-16 · `write_export_files` podía escribir fuera del destino vía symlink
- **Estado:** Corregida. **Probable** originalmente (requería un symlink previo
  dentro del destino), ahora se comprueba el padre canónico tras crear los
  directorios. `src-tauri/src/lib.rs`.

### INC-17 · Pegar/insertar instancia de componente sin validar anidamiento
- **Estado:** Corregida. Se amplía INC-05 a `paste` e `insertComponentInstance`
  (mismo modelo de contenido, mismo mensaje de error).

---

## Falsos positivos / decisiones de no cambio

- **FP-01 · `insertHtml`/`importHtmlFiles` parecen descartar el resultado:** el
  pipeline de importación muta `project` in situ (`project.pages.push`), de modo que
  el `set({ project: { ...project } })` del store sí conserva las páginas nuevas.
  Verificado leyendo `src/core/import.ts`.
- **FP-02 · `x === page.root` siempre falso tras `cloneNode`:** no es un bug: provoca
  objetos de página nuevos (identidad inmutable), nunca datos perdidos.
- **FP-03 · `extraConflicts` sin uso:** campo declarado y usado una sola vez en
  `borderWidth`; no tiene consumidor. Se deja documentado en specs como reserva
  (eliminarlo cambiaría la interfaz pública de `UtilitySpec` sin beneficio).
- **FP-04 · `percent_decode` con `i + 2 < bytes.len()`:** la condición exige los dos
  dígitos hexadecimales completos; es correcta.
- **FP-05 · `headExtras` se emiten verbatim en la exportación:** es el comportamiento
  de importación documentado (「non-managed head elements preserved verbatim」).
  Riesgo residual aceptado y listado en known-limitations.

### INC-18 · Los diálogos JS nativos (prompt/confirm) no funcionan en el webview de Tauri
- **Estado:** Corregida. **Confirmada por el usuario en la app real** (el botón
  «crear componente» del outline no hacía nada) + causa raíz: WKWebView no
  implementa los paneles JS de WKUIDelegate, de modo que `window.prompt` /
  `window.confirm` devuelven inmediatamente sin mostrar nada. El test e2e pasaba
  porque el navegador real SÍ los implementa — falso negativo de tests en
  navegador para código destinado al webview de Tauri.
- **Impacto real:** 7 controles afectados, incluidos tres flujos destructivos
  que quedaban «muertos» en la app empaquetada (borrar página, borrar
  componente, reemplazo masivo) y la creación de componentes/etiquetas.
- **Corrección:** diálogos genéricos in-app (`ConfirmDialog`/`PromptDialog`)
  gestionados por `confirmRequest`/`promptRequest` en el store, con el `Modal`
  y los estilos del proyecto; migrados los 7 sitios (outline, paleta de
  comandos, etiquetado por doble clic, archivos ×2, find&replace, cerrar
  ventana). Botón destructivo con variante `tw-button-danger`.
- **Lección para tests:** los caminos con confirmaciones deben verificarse
  mediante los modales in-app, no con `page.on("dialog")`.

### INC-19 · La tabla de specs del inspector seguía emitiendo clases inválidas (remesa 2)
- **Estado:** Corregida. **Reportado por el usuario**: «justify content y align
  items usan la misma clase».
- **Causa raíz:** misma familia que INC-01 pero en specs que aparentemente no
  necesitaban prefijo. Verificación exhaustiva con una sonda Playwright contra
  el runtime Tailwind v4.3.3 REAL del proyecto (348 clases comprobadas): 19
  combinadas inválidas. Segunda pasada con la colección sistemática de todo lo
  que la UI puede emitir (keywords × desplegables × lados × variante): 7 specs
  más sin prefijo + valores inválidos de desplegable.
- **Corregido:**
  - specs sin prefijo: `flexDirection`/`flexWrap` (→ flex-row/flex-wrap),
    `flexGrow`/`flexShrink` (→ grow-0/shrink-0), `fontFamily` (→ font-sans),
    `textWrap` (→ text-wrap/nowrap/balance/pretty), `blur` (→ blur-sm),
    `justifyContent`/`alignItems` (→ justify-*/items-*).
  - valores inválidos: `w-none`/`h-none` (none solo válido en max-*),
    `max-w-auto`/`max-h-auto` (auto fuera del desplegable y del builder),
    `gap-auto` (fuera del desplegable y del builder), `rounded-px`/`aspect-px`/
    `rotate-px`/`translate-x-px` (px fuera de la escala length), `aspect-4`
    (números → aspect-[n]), `border-px` (px → border/border-x… = 1px).
  - `textColor.matchBase` excluye los sufijos de text-wrap (si no, aplicar un
    color de texto borraba `text-wrap`/`text-nowrap`/`text-balance`/`text-pretty`).
- **Prevención permanente:** `e2e/tailwind-spec-compliance.spec.ts` recolecta
  TODA clase que el inspector puede emitir y verifica su existencia en el
  runtime real de Tailwind. Si la tabla de specs se desvía de la especificación,
  el test falla.

### INC-20 · El modal robaba el foco en cada render (no se podía escribir en Ajustes)
- **Estado:** Corregida. **Reportado por el usuario en la app**: «al ir a
  escribir, pone una letra y se pierde el foco del input».
- **Causa raíz:** el efecto de `Modal` (listener de Escape + `ref.focus()`)
  dependía de `onClose`, que es una arrow nueva en cada render del diálogo.
  Cada tecla en un input vinculado al store actualizaba el proyecto →
  re-render → el efecto se re-ejecutaba → `focus()` devolvía el foco al
  contenedor del modal. Por eso solo ocurría en las secciones cuyos inputs
  escriben en el store (colores, fuentes, nombres de página) y no en las de
  estado local.
- **Corrección:** el listener de Escape usa una ref al último callback (sin
  re-suscribirse) y el foco se aplica SOLO al montar. Además, editar un token
  de color/fuente ya no lo mueve al final de la lista (reemplazo in situ en el
  store), evitando reordenamientos al teclear.
- **Prevención:** `e2e/settings-focus.spec.ts` teclea carácter a carácter en
  las secciones afectadas y comprueba foco + valor completo. Verificado que el
  test FALLA sin el fix (regresión real detectada) y pasa con él.

### INC-21 · Fugas de atributos de editor en el código exportado
- **Estado:** Corregida. **Reportado por el usuario**: `data-twprops` con todo el
  texto de los props aparecía en el HTML exportado.
- **Causa raíz:** el serializador filtraba por prefijo `data-tw-`, pero
  `data-twprops` **no** lleva guión tras `tw` (`data-twpr…`), así que nunca se
  filtraba. El test de higiene de exportación existente pasaba de forma vacua
  porque el proyecto del arnés no tenía instancias de componente.
- **Segundo bug encontrado en la misma línea:** `data-tw-scroll-anim` SÍ empezaba
  por `data-tw-` y se borraba en la exportación, rompiendo el contrato
  documentado (el runtime `assets/scroll-animations.js` no encontraba nada).
- **Corrección:** conjunto explícito `EDITOR_ONLY_ATTRS` (`data-tw-id`,
  `data-twprops`, `data-canvas`) compartido por `serialize.ts` y
  `exportReact.ts`; el documento del lienzo los mantiene, la exportación y la
  previsualización nunca. Los atributos de usuario (`data-role`, etc.) y
  `data-tw-scroll-anim` se conservan.
- **Prevención:** el arnés de exportación siembra ahora una instancia real y un
  elemento con animación on-scroll; el e2e comprueba que `data-twprops` desaparece
  y que `data-tw-scroll-anim` + `assets/scroll-animations.js` siguen presentes.
  Verificado que el e2e FALLA con el filtro antiguo (reproduce la fuga exacta
  del usuario) y pasa con el fix. Test unitario añadido en
  `tests/parse-serialize.test.ts`.

### INC-22 · «Open in browser» abría siempre la portada
- **Estado:** Corregida. **Reportado por el usuario**: la previsualización en el
  navegador cargaba siempre la primera página en lugar de la seleccionada.
- **Causa raíz:** `startBrowserPreview` abría `http://127.0.0.1:<port>/`
  (raíz → `index.html`, la portada), ignorando la página activa.
- **Corrección:** la URL de inicio es ahora la de la página activa
  (`previewStartUrl`, helper puro en `src/core/preview.ts`); si la página activa
  está oculta (no se exporta) se cae a `index.html` para no acabar en un 404.
- **Prevención:** `tests/preview.test.ts` (página activa, oculta → index, sin
  página → index). El arranque del servidor requiere Tauri, por lo que la
  comprobación de extremo a extremo corresponde a la app empaquetada (QA).

### INC-23 · Los 7 «fallos preexistentes» de e2e — causas raíz y resolución
Auditados uno a uno (todos reproducidos en `main` vía worktree antes de tocarlos):

1. **`zz-*.test.ts` (2 tests, ambos navegadores)** — cinco ficheros de depuración
   (`zz-dnd2/3/4`, `zz-variant-debug`, `zz-variant2`) que crashean con
   `ReferenceError: srcdoc is not defined`: eran scripts de consola para el
   navegador, nunca convertidos en specs reales. **Eliminados** (código muerto).
2. **`app-ui` (2 tests)** — aserción obsoleta: esperaba el marcador
   `__twStudioCanvas` DENTRO del srcdoc, pero ADR-010 movió el bridge a un
   script externo (`/canvas-bridge.js`). **Test actualizado** para comprobar
   la etiqueta del script externo. De paso se corrigió un fallo real que el
   test destapó: `listen("menu-event")` en `App.tsx` no capturaba el rechazo
   fuera de Tauri (promesa sin manejar en la consola del arnés).
3. **`m7-features` variant chips (2 tests)** — **bug real**: al escribir en un
   breakpoint, el valor de la misma propiedad en OTROS breakpoints no se
   reemplazaba (quedaba `sm:p-2` junto a `md:p-3`). Corregido en
   `writeProperty` (reemplazo por breakpoint respetando los estados). Además
   el test tenía dos aserciones imposibles: prohibía cualquier `sm:` (la
   plantilla del héroe incluye `sm:text-6xl` legítimo) y esperaba que
   desactivar un chip BORRASE las clases ya escritas. **Test corregido** para
   comprobar la propiedad editada y el comportamiento real de los chips.
4. **`export-render` webkit (1 test)** — WebKit devuelve el color oklch con más
   dígitos (`…262.881012`) que Chromium. **Test corregido** para comparar por
   prefijo.

**Estado final: 84/84 e2e en verde** (chromium + webkit). Flake conocido
documentado: `animation-tokens.spec.ts` en webkit falló una vez bajo carga
completa de la suite (20/20 al repetirlo aislado); usa esperas fijas y debería
migrar a condiciones de sondeo.

### INC-24 · Sección Component del inspector y preview multi-página (reportado por el usuario)
- **Estado:** Corregida.
- **Props que no se reflejaban**: `setComponentPropValue` buscaba el nodo
  destino con los ids de la DEFINICIÓN, pero las instancias se clonan con ids
  nuevos → solo funcionaba en la primera instancia; en las demás no hacía nada
  (el input se actualizaba pero el lienzo no). Corregido resolviendo el nodo
  por posición entre definición e instancia (`resolveInstanceNode`), aplicado
  sobre el clon que se guarda. Tests nuevos.
- **«Update all instances» no propagaba texto**: con la preservación de
  contenido, una instancia cuyo texto NUNCA se personalizó se quedaba con el
  texto viejo de la definición. Ahora el sync adopta el texto actual de la
  definición salvo en los props realmente personalizados por la instancia
  (comparando con el valor guardado al crear la instancia). Test nuevo.
- **«Detach»**: verificado que funciona (store y UI, e2e); el usuario lo
  percibía junto a los otros dos fallos de la misma sección.
- **Preview multi-página**: «Open in browser» con el servidor ya levantado
  PARABA y reiniciaba el servidor. Ahora, si `previewActive`, solo abre la
  página activa en el navegador (sin tocar el servidor): se puede cambiar de
  página en el menú Pages y volver a pulsar preview. La recarga en vivo
  (`live-reload`) sigue funcionando sobre la URL abierta.
- **Robustez**: `newProject`/`openProjectDir` ahora cierran el borrador del
  editor de componentes (invariante del store; sin eso, un nuevo proyecto
  heredaba un borrador apuntando a una definición ajena).

### INC-25 · Sección Component retirada del inspector + preview sin reflejar estilos
- **Estado:** Corregida. **Reportado por el usuario**.
- **Sección Component retirada del menú Design** (petición expresa): la gestión
  de componentes vive en el panel Archivos (Edit, Update instances, Insert,
  Export, Delete) y en el editor dedicado a pantalla completa. El contenido de
  cada instancia se edita directamente en el lienzo.
- **El preview no reflejaba los cambios de estilo**: el servidor local de
  previsualización enviaba `Cache-Control: no-store` SOLO en `/__version`; los
  assets (HTML/CSS/JS) se servían sin cabeceras de caché, así que el navegador
  los cacheaba y la recarga del live-reload mostraba el CSS antiguo. Ahora
  **ninguna** respuesta del preview se cachea (test Rust con petición HTTP
  real que verifica la cabecera).
- **Fallos silenciosos del rebuild**: `rebuildPreview` tenía un `catch {}`
  vacío; si el export fallaba, el preview quedaba obsoleto sin explicación.
  Ahora se muestra el error en la barra de estado (sin interrumpir la edición).

### INC-26 · Preview seguía mostrando contenido/estilos antiguos + enlace «missing»
- **Estado:** Corregida. **Reportado por el usuario**: «la página se recarga,
  pero no se ven ni los estilos nuevos ni el contenido nuevo».
- **Causa raíz:** las cabeceras `Cache-Control: no-store` (INC-25) evitan que el
  navegador GUARDE nuevos recursos, pero **no invalidan entradas ya cacheadas**
  por sesiones anteriores: la pestaña de preview abierta antes del fix seguía
  reusando el `main.css` viejo en cada recarga.
- **Corrección (no depende de cabeceras):** cada build de preview añade un
  sufijo anti-caché a las URLs de assets (`assets/main.css?v=<timestamp>`),
  de modo que la recarga en vivo descarga recursos con URL nueva. La
  exportación normal (sin `cacheBust`) mantiene las URLs limpias.
  El servidor Rust ya separaba el query string al resolver rutas ✓ (test
  Rust de `resolve_preview_path` con query existente).
- **Enlace «pricing.html is external or missing»**: el handler solo comparaba
  con `page.fileName`; ahora también acepta el slug del NOMBRE de la página y,
  si no encuentra nada, el mensaje lista las páginas disponibles (diagnóstico
  directo en lugar de un callejón sin salida).
- **Verificación:** e2e nuevo que comprueba que con `cacheBust` el HTML lleva
  `main.css?v=…` y `scroll-animations.js?v=…`, y que sin él las URLs quedan
  limpias. 86/86 e2e.
cat >> docs/testing/test-results.md <<'EOF'

### Recarga en vivo sin caché + preview que sigue a la página (INC-27)
**PASS** — e2e de live-reload actualizado al nuevo mecanismo (verifica la
reescritura del documento vía fetch no-store). 86/86 e2e, 203 unitarias.

### INC-28 · El preview compilaba CSS parcial (página sin estilos) — diagnosticado en disco
- **Estado:** Corregida. **Reportado por el usuario**: «he cambiado un texto y
  nada, pero al cambiar un color de un botón, se ha quedado en blanco».
- **Diagnóstico con datos reales** (`.preview` del usuario en disco): el
  `main.css` exportado tenía 160 reglas pero le faltaban 33 de las 124 clases
  usadas en el HTML —incluidas `flex-col`, `italic`, `w-16`, `rounded-2xl`,
  `text-xl`, el `bg-lime-400` recién puesto—. Botones sin regla = fondo blanco.
  Además `landing.html` del preview estaba desactualizado (22:00) frente al
  último rebuild (22:17).
- **Causa raíz 1 — compilación parcial**: `compileTailwindCss` resolvía en
  cuanto el CSS parecía «estable» (dos lecturas iguales), pero el runtime de
  Tailwind escribe la hoja por etapas: dos polls consecutivos podían coincidir
  a mitad de compilación y devolver una hoja incompleta. **Fix**: marcador de
  fin de escaneo (`bg-[#010203]` añadido al documento); solo se resuelve cuando
  el marcador aparece en el CSS. En timeout: si el marcador está, la hoja es
  completa; si no, se FALLA con error visible (mejor que publicar media hoja).
- **Causa raíz 2 — rebuilds concurrentes**: dos `rebuildPreview` en paralelo
  escribían el mismo `.preview` y dejaban páginas sin actualizar. **Fix**: los
  rebuilds se encadenan (uno a la vez).
- **Verificación**: compilación real del HTML del usuario (6 páginas, 18.6KB):
  207ms con TODAS las clases presentes; suite completa 203 unitarias + 86/86 e2e.

### INC-29 · Animaciones on-scroll sin regla CSS (no se veían ni en preview ni en export)
- **Estado:** Corregida. **Reportado por el usuario**: «las animaciones con
  scroll into view no funcionan».
- **Diagnóstico sobre el `.preview` real del usuario**: el atributo
  `data-tw-scroll-anim` y el `scroll-animations.js` SÍ estaban en el HTML
  exportado, pero el `main.css` contenía `.animate-[slide-left…]` y
  `.animate-[fade-in…]` (las que aparecían como clase en el HTML) y **NO**
  contenía `.animate-[rubber-band…]` — la de scroll. Motivo: la clase
  `animate-[…]` solo existe cuando el script la añade AL HACER SCROLL, así que
  Tailwind nunca la vio al compilar: la regla no existía y añadirla en tiempo de
  ejecución no hacía nada. (En el lienzo SÍ funcionaba porque allí el runtime de
  Tailwind compila en vivo y detecta la clase cuando aparece.)
- **Corrección:** `buildSafelistCss` ahora recorre las páginas y añade al
  `@source inline()` las clases `animate-[…]` de todos los elementos con
  `data-tw-scroll-anim`, de modo que la regla se compile siempre. Verificado
  contra el runtime real: con el `@source inline`, la regla aparece en el CSS.
- **Tests:** dos unitarios nuevos (animación sola + combinada con el safelist
  del usuario). 205 unitarias, 86/86 e2e.

### INC-30 · Importar sin proyecto + toggle de apariencia (reportado por el usuario)
- **Estado:** Corregida.
- **Import HTML plano/carpeta pedía proyecto previo**: `importHtml` e
  `importSiteDir` lanzaban «Open or create a project first.» cuando no había
  proyecto, pero la pantalla de bienvenida ofrece «Import HTML site…» como
  alternativa a crear proyecto. Ahora ambas acciones **crean el proyecto a
  partir del sitio importado** (nombre tomado de la portada importada).
- **Toggle claro/oscuro**: el botón del toolbar solo cambiaba `previewDark`
  (el lienzo), no la app; el usuario entendía que no funcionaba. Ahora el botón
  (y el elemento de menú «Toggle Appearance») cambian **app + preview del
  lienzo** a la vez, con tooltip descriptivo.
- **Verificación:** `e2e/appearance-import.spec.ts` — el toggle cambia el
  `class` de `<html>` de la app Y del iframe del lienzo (ida y vuelta);
  importar HTML desde la bienvenida crea el proyecto y renderiza la página
  importada. 90/90 e2e.

### INC-31 · Modo oscuro: lienzo con página blanca y preview siempre claro
- **Estado:** Corregida. **Reportado por el usuario**.
- **Causa 1 — el lienzo se veía blanco en oscuro**: el `<html class="dark">`
  llegaba al iframe, pero el **fondo de la página** no: los componentes con
  variantes `dark:` se adaptaban sobre un fondo blanco (y los que no las
  tienen, como el navbar, «seguían en claro»). Ahora el documento de edición
  lleva `dark:bg-gray-950` en `<html>` y `<body>` (solo en canvas/preview;
  la exportación normal no añade clase: el sitio decide su modo).
- **Causa 2 — la app arrancaba en oscuro pero el lienzo en claro**:
  `previewDark` (lienzo) y `appearance` (app) se sincronizaban solo al pulsar
  el toggle, no al inicio. Ahora `previewDark` arranca según `appearance`
  (por defecto y al restaurar preferencias).
- **Causa 3 — el preview del navegador siempre en claro**: `exportProject` no
  recibía el modo, así que el `<html>` del preview nunca llevaba `dark`.
  Nuevo `ExportOptions.dark`: los builds de preview pasan
  `dark: appearance === "dark"`; la exportación normal no lo usa.
- **Robustez**: el cambio de modo **regenera** el documento del lienzo en vez
  de parchear `classList` (el parcheo dejaba restos y no funcionaba igual en
  todos los motores — webkit lo destapó).
- **Verificación**: e2e nuevos — fondo oscuro real del lienzo (idobjetdown y
  vuelta), `<html class="dark">` solo con la opción `dark`, toggle app+lienzo.
  94/94 e2e.

### INC-32 · Preview: body sin fondo oscuro y preview que no cambia a claro
- **Estado:** Corregida. **Reportado por el usuario**: «en la preview de
  navegador, el body no tiene el color oscuro, y aunque ponga modo claro en el
  editor, la preview sigue siendo en oscuro».
- **Causa 1**: el fondo oscuro (`dark:bg-gray-950`) solo se añadía al
  documento de EDICIÓN; los builds de preview (mismo contexto «export») no lo
  llevaban. Ahora `ExportOptions.darkBackground` lo aplica **solo** cuando
  `dark && liveReload` (build de preview); la exportación final nunca impone
  fondo (comprobado sobre la etiqueta `<body>`, ya que el contenido del
  usuario puede tener sus propias clases `dark:*`).
- **Causa 2**: el cambio de apariencia no reconstruía el preview (el efecto de
  rebuild solo dependía del proyecto y la página activa), así que al pasar a
  claro el navegador seguía mostrando el HTML oscuro anterior. La apariencia
  entra ahora en las dependencias del rebuild (500ms de debounce).
- **Verificación**: e2e nuevo que distingue preview oscuro (fondo en `<html>` y
  `<body>`), exportación final oscura (sin fondo impuesto) y exportación normal
  (sin dark). 96/96 e2e.

### INC-33 · La exportación ignoraba el modo oscuro
- **Estado:** Corregida. **Reportado por el usuario**: «cuando exporto la
  página, aunque la tenga en modo oscuro, se exporta siempre en modo claro».
- **Causa:** `exportSite` nunca pasaba el modo a `exportProject` (decisión de
  diseño previa: «la exportación no fuerza el modo»), pero el usuario diseña en
  oscuro y espera que el sitio exportado lo esté.
- **Corrección:** la exportación ahora respeta el modo de la app por defecto
  (`dark: appearance === "dark"`) y el **diálogo de exportación tiene un toggle
  explícito** «Export in dark mode» para anularlo. La exportación final sigue
  **sin imponer fondo** (`dark:bg-*`): eso es del preview; el sitio decide su
  fondo.
- **Verificación:** e2e con `dark: true` → `class="dark"` en el `<html>` de
  todas las páginas; sin la opción, exportación en claro. 98/98 e2e.

### INC-34 · La exportación en oscuro no llevaba el fondo de página
- **Estado:** Corregida. **Reportado por el usuario**: «no está añadiendo la
  clase al body (class="dark:bg-gray-950") aunque he seleccionado exportar como
  modo oscuro».
- **Causa 1 (diseño)**: en INC-33 dejé el fondo oscuro solo para previews; la
  exportación final no lo incluía. Ahora `exportSite` pasa `darkBackground`
  junto a `dark`: **lo que se diseña en oscuro se exporta en oscuro**, fondo
  incluido, para que el sitio coincida con el editor.
- **Causa 2 (bug real en el pipeline)**: `exportProject` sobreescribía el
  `darkBackground` recibido con su propio cálculo (`dark && liveReload`),
  ignorando la opción explícita. Ahora respeta el valor recibido
  (`options.darkBackground ?? …`).
- **Causa 3 (test)**: el arnés de e2e pasaba `darkBackground: false` explícito
  cuando no se indicaba, anulando el default del pipeline. Se pasa `undefined`.
- **Verificación**: e2e distingue preview oscuro, exportación oscura (clase +
  fondo en `<html>`/`<body>`) y exportación en claro (sin nada). 98/98 e2e.
