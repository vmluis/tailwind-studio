# Test Results

All commands executed on macOS 27.0.1 (arm64), Node 22.17.1, Rust 1.99.0.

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
