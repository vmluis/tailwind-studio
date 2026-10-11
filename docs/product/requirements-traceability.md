# Requirements Traceability Matrix

Status values: `Not researched → Researched → Planned → In progress →
Implemented → Tested → Verified → Blocked → Deferred`.
Only `Verified` means acceptance criteria passed in executed tests.

Legend: R = requirement id; area = subsystem; sources = research doc.

## A. Application shell (M1)

| R | Requirement | Status | Evidence |
|---|---|---|---|
| A1 | Launchable native macOS app with native menus | Verified | `cargo check` OK; menu built in lib.rs; build completes (see test-results) |
| A2 | Resizable/collapsible panels, remembered layout | Implemented | PanelDivider drag + localStorage persistence (manual QA pending) |
| A3 | Light/dark appearance | Implemented | App.tsx toggles `.dark`; toolbar + View menu |
| A4 | Project name + dirty indicator in title bar | Implemented | TitleBar.tsx |
| A5 | Keyboard shortcuts (undo/redo/save/new/open/export/zoom/devices) | Implemented | App.tsx + native menu accelerators |
| A6 | Status bar with save state, page/asset counts | Implemented | StatusBar.tsx |

## B. Document model & canvas (M2)

| R | Requirement | Status | Evidence |
|---|---|---|---|
| B1 | Structured IR with stable ids | Verified | tests/parse-serialize.test.ts, tree.test.ts |
| B2 | Deterministic HTML round-trip (loss-tolerant) | Verified | round-trip test; script/style/comment preservation tests |
| B3 | Parse preserves unknown markup | Verified | parser tests |
| B4 | Canvas renders real page w/ Tailwind | Implemented | Canvas.tsx + @tailwindcss/browser runtime |
| B5 | Selection (single/parent-cycle/multi) w/ overlays | Implemented | canvas bridge + Canvas overlays |
| B6 | Insert/move/reorder/delete/duplicate/wrap with content-model validation | Verified | tree.test.ts + store tests |
| B7 | Outline tree sync, search, labels, drag-move | Implemented | LeftPanel.tsx |
| B8 | Undo/redo w/ coalesced transactions | Verified | history tests + store undo test |
| B9 | Inline text editing with commit/cancel | Implemented | canvas script contenteditable |

## C. Tailwind styling engine (M3)

| R | Requirement | Status | Evidence |
|---|---|---|---|
| C1 | Utility-aware inspector across all documented property groups | Verified | specs table + inspector tests (display/spacing/typography/colors/borders/effects) |
| C2 | Bidirectional class editing; unknown classes preserved | Verified | classes.test.ts |
| C3 | Responsive breakpoint variants (sm..2xl) | Verified | variant tests |
| C4 | State variants (hover/focus/focus-visible/active/disabled/dark) | Implemented | variant chips + writeProperty |
| C5 | Theme tokens (`@theme` colors/fonts) + Google Fonts + safelist | Implemented | buildThemeCss test; Settings dialog |
| C6 | Sides-aware spacing with deterministic expansion | Verified | expansion tests |
| C7 | Canvas updates without full re-render | Implemented | diffHtml patches in Canvas |

## D. Projects & code editor (M4)

| R | Requirement | Status | Evidence |
|---|---|---|---|
| D1 | Project create/open/save/save-as, atomic writes + .bak | Implemented | store + Rust commands |
| D2 | Multi-page management (create/dup/rename/delete/homepage/hide) | Implemented | store + Settings dialog |
| D3 | Assets: import, preview, reference-aware delete | Implemented | store + assets service |
| D4 | Code editors (HTML/CSS/JS) with explicit Apply | Implemented | CodePanel + CodeMirror |
| D5 | Autosave recovery + recovery prompt | Implemented | autosave + RecoveryDialog |
| D6 | Schema validation + migration | Verified | project.test.ts |
| D7 | Round-trip: save → close → reopen preserves document | Implemented | project persistence (e2e pending) |

## E. Components (M5)

| R | Requirement | Status | Evidence |
|---|---|---|---|
| E1 | Searchable categorized library (original components) | Implemented | components.ts + ComponentLibrary |
| E2 | Drag-to-canvas with validity + drop indicator | Implemented | dragBus + Canvas dnd |
| E3 | Reusable components w/ props, instances, sync, detach | Verified | store component tests |
| E4 | Component identity preserved across save/reopen | Implemented | data-twprops in project.json |

## F. Import / preview / export (M6)

| R | Requirement | Status | Evidence |
|---|---|---|---|
| F1 | Import HTML site (folder + paste) w/ asset copying + ref rewrite | Implemented | import.ts + ImportDialog |
| F2 | Import reports unresolved refs; preserves unsupported markup | Verified | import tests |
| F3 | Device presets + zoom + dark canvas | Implemented | Toolbar + Canvas |
| F4 | Export static site w/ real Tailwind compilation | Implemented | export.ts + compile.ts |
| F5 | Export options (minify, referenced-only assets) | Implemented | ExportDialog |
| F6 | Export verification + written-file report | Implemented | export verification pass |
| F7 | E2E: generated site renders in a browser (Playwright) | Planned | e2e/ suite to be added |

## G. Cross-cutting

| R | Requirement | Status | Evidence |
|---|---|---|---|
| G1 | Undo/redo across all edit types | Verified | tests |
| G2 | Security: scoped fs, path validation, no path traversal, CSP | Implemented | lib.rs validation + tauri.conf CSP |
| G3 | Accessibility: keyboard nav, labels, semantic templates | Implemented | templates + aria attributes |
| G4 | Performance on large documents | Planned | benchmark project to be measured |
