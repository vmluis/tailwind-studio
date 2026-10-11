# Implementation Status

Status values: Not researched / Researched / Planned / In progress /
Implemented / Tested / Verified / Blocked / Deferred.

Last updated: 2026-10-12 (Milestone 6 build; release build green).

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
| M7 Advanced editing | Deferred | see known limitations |
| M8 Hardening & release | In progress | packaging done; security review pass needed |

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

### Known gaps (tracked, not faked)
- Margin/padding drag handles on the canvas → deferred (inspector + variants
  cover the same ground).
- Panel rearrangement between left/right sidebars → deferred.
- Group/peer variant one-click editing → add `group`/`peer` marker class then
  use variant chips.
- Element resize handles (img/column) → deferred.
- JS Tailwind plugins → unsupported (compiler runs in WebKit).
- SASS → unsupported.
- Animations panel, check-for-issues audit, image optimization, sitemap,
  export scripts, favorites, cross-project component files → deferred.
- tauri-driver automation of the packaged app → not set up; e2e uses the
  browser harness + Playwright instead.
