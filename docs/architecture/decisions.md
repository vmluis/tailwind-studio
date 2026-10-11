# Architecture Decision Records

## ADR-001: Tauri 2 + React + TypeScript + Vite (over Electron / native Swift)

**Status:** Accepted.

Desktop shell is Tauri 2 (native macOS menus, window, traffic-light overlay
title bar), UI is React 19 + TypeScript (strict) + Vite 8. Chosen because:
- Rust backend gives a principled trust boundary: all filesystem work is in
  `src-tauri/src/lib.rs` with path validation (home/Volumes/tmp scope, no
  traversal, atomic writes).
- The editing engine must render real web content with selection, drag and
  text editing — a native WebKit-only implementation would make this harder
  without benefit (macOS WebView is the same engine Tauri uses).
- Far smaller bundle (4.85 MiB vs ~150MB Electron) on a machine with 16GB RAM.

Trade-offs accepted: WebKit (not Chromium) rendering in canvas — modern CSS
(Tailwind v4 targets evergreen browsers) is fine; Tailwind's browser runtime
runs in WKWebView (verified in e2e with Chromium parity of compiled CSS).

## ADR-002: Document IR as single source of truth (never the live DOM)

The editor keeps a structured IR (stable ids, attr map, ordered class tokens,
component metadata) in the Zustand store. Canvas, outline, inspector, code
editor and export all derive from it. The rendered DOM is a projection.

Consequences:
- Node identity survives re-renders and patches.
- Export is deterministic and id-free.
- "The DOM is not the source of truth" also protects sync: the HTML editor
  applies changes by re-parsing into the IR, so visual and code views cannot
  silently overwrite each other (Apply is explicit).

## ADR-003: Selection/hover chrome drawn in the parent document

The canvas iframe reports element rects via postMessage; the parent draws
overlays in its own DOM. Guarantees editor chrome can never be part of exported
HTML, and works with a sandboxed iframe (`allow-scripts`, no
`allow-same-origin`).

## ADR-004: Tailwind v4 compiled by its own browser runtime

`@tailwindcss/browser@4.3.3` (the same compiler as the npm `tailwindcss`
package) runs in a hidden iframe for canvas/preview, and its emitted
`<style>` is extracted for `assets/main.css` on export.

Why not the Node CLI: shipping a Node runtime + native oxide binaries as
sidecars was out of scope for this milestone; the browser runtime produces a
real static CSS artifact on the user's machine. Limitation + alternative
documented in docs/release/known-limitations.md (JS Tailwind plugins).

## ADR-005: Class writes use a domain-checked spec table, not tailwind-merge

`src/core/specs.ts` declares ~45 utility specs with keywords, side prefix
maps, scales and (where needed) custom matchers for ambiguous prefixes
(`text-` is font-size, text-align AND text-color). Conflict removal is
restricted to tokens inside the spec's value domain, so e.g. `border-red-500`
survives a border-width change. Side-specific writes expand an all-sides token
into remaining sides (`p-4` + top 8 → `pt-8 pr-4 pb-4 pl-4 px-4 py-4`) for
deterministic rendering. Unknown/arbitrary classes are always preserved.

## ADR-006: Project format = `.tws` directory (not a zip)

`project.json` + `assets/` + `.recovery/`. Chosen over a single zip archive:
atomic JSON writes with a rolling `.bak`, no zip dependency, assets editable
in Finder. Exports never touch the project.

## ADR-007: CodeMirror 6 over Monaco

Actively maintained, bundles without web-worker configuration, enough
capability (highlighting, folding, search) for HTML/CSS/JS editing.

## ADR-008: History = full-document snapshots with coalescing

Simplicity and correctness over patch inverted-journals. Undo/redo restores
exact document state (incl. selection validity repair). Coalescing by
`coalesceKey` + 700ms window for typing/dragging; no-op transactions are
dropped. Benchmarked later (docs/testing/test-results.md).

## ADR-009: Autosave = recovery snapshots, not silent overwrite

Every 20s while dirty: `.recovery/autosave.json`. Explicit Save writes
`project.json` atomically (temp + rename) after a `.bak` copy. On open,
existing recovery snapshots prompt the user. Save success is only reported
after the rename succeeds.
