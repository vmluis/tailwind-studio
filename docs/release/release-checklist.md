# Release Checklist

Use this for each release candidate. Every box must be checked with evidence.

## Build

- [ ] `pnpm install` clean (postinstall copies the Tailwind runtime)
- [ ] `pnpm typecheck` — 0 errors
- [ ] `pnpm test` — all suites green (133 tests expected at this milestone)
- [ ] `pnpm test:e2e` — all e2e green (47 tests across Chromium + WebKit)
- [ ] `cd src-tauri && cargo test` — Rust security + preview + optimize tests green (15)
- [ ] `pnpm tauri build` — produces `Tailwind Studio.app` + `.dmg`
- [ ] Version bumped in `package.json`, `src-tauri/tauri.conf.json`,
      `src-tauri/Cargo.toml`

## Packaging

- [ ] App icon present (original artwork: sky→indigo gradient, TW monogram)
- [ ] Bundle identifier `com.tailwindstudio.desktop`
- [ ] `.app` launches from Finder (smoke test) with no console errors
- [ ] DMG mounts and drags to Applications cleanly

## Manual QA (packaged app, GUI)

- [ ] Create project via native dialog → save → reopen (round trip)
- [ ] Insert hero + style it (color/spacing/typography) → save → reopen
- [ ] Drag asset from Files panel → renders on canvas → export renders it
- [ ] Import a folder-based HTML site (pages + assets + rewritten refs)
- [ ] Export → serve output with `python3 -m http.server` → verify pages,
      styles, and responsive breakpoints in a browser
- [ ] Recovery: edit, kill the app (no save), reopen → restore snapshot
- [ ] Open in browser: preview serves and renders; re-click after edits
- [ ] Optimize an image asset (quality + WebP) and check references rewrite
- [ ] Import a .twcomp file; export one and re-import it
- [ ] Preview mode: internal links navigate, page JS runs
- [ ] Large document (1000+ elements) stays responsive (canvas typing,
      inspector edits, undo)

## Security review

- [ ] No new Tauri commands without path validation + a unit test
- [ ] CSP unchanged or stricter (default-src 'self', frame-src 'self' data:)
- [ ] No secrets, telemetry, or network calls beyond Google Fonts
- [ ] `cargo test` security suite still covers new commands

## Documentation

- [ ] `docs/development/implementation-status.md` matches reality
- [ ] `docs/release/known-limitations.md` updated (every limitation has an
      alternative)
- [ ] `docs/testing/test-results.md` has this run's results with dates
- [ ] `docs/user/user-guide.md` reflects the shipped UI
- [ ] `AGENTS.md` still accurate (commands, rules)

## Release

- [ ] Git tag `v<version>` on the release commit
- [ ] DMG + zip uploaded as the release artifact
- [ ] Release notes: new features, fixed bugs, known limitations
