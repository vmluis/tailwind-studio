# Test Plan

## Layers

1. **Unit** (Vitest, happy-dom): `src/core/**` — pure engine code.
   - parse/serialize (round-trip, escapes, void/raw/inline, ids, script
     content preservation, malformed recovery)
   - tree ops + content model (insert/move/remove/duplicate/wrap/unwrap/
     reorder, nesting violations, cycles)
   - class engine + inspector (parse, variants, arbitrary values, conflict
     domains, sides expansion, keyword/text- disambiguation, unknown class
     preservation, clear)
   - history (transactions, coalescing, no-op dropping, undo/redo)
   - project lifecycle (create/validate/repair/migrate/theme/safelist)
   - buildDoc (canvas/preview/export variants)
   - export helpers (asset discovery, minifiers)
   - store flows (insert, undo/redo, components, applyPageHtml)
   - import (home detection, unresolved refs, external skipping)
2. **Integration** (Vitest): store + tree + inspector combined flows (the
   store tests above exercise multiple subsystems together).
3. **E2E** (Playwright):
   - `e2e/export-render.spec.ts` — real export pipeline in-browser + rendered
     site verification (Tailwind compile artifacts, computed styles,
     responsive behavior, export hygiene).
   - `e2e/app-ui.spec.ts` — app shell smoke (welcome → create project →
     panels → canvas with Tailwind runtime → component insert → inspector).
4. **Manual QA (packaged app)** — Tauri IPC flows not automatable in this
   environment: open/save projects, asset import, export to Finder, recovery
   prompt. Recorded in test-results.md as "requires manual run".

## Environment matrix

- macOS 27 (arm64), Node 22.17.1, Rust 1.99.0, Xcode 27.
- Unit/integration/e2e all executed here (see test-results.md).
- Tests that could NOT run: none — full suite executed. tauri-driver
  automation was not set up (documented alternative: browser harness e2e).

## Commands

```bash
pnpm typecheck
pnpm test              # vitest run
pnpm test:e2e          # playwright test (webServer: pnpm dev)
pnpm tauri build       # release bundle
```
