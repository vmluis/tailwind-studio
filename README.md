# Tailwind Studio

A native macOS visual website builder powered by **Tailwind CSS v4**.

Create responsive, multi-page websites by dragging components onto a live
canvas, styling them through a utility-aware inspector, and dropping into the
underlying HTML/CSS/JS whenever you want code-level control. Projects save to
a versioned `.tws` project directory and export to a standard static website
with Tailwind CSS compiled from your actual content.

## Highlights

- **Real visual editing** — the canvas renders the actual page (Tailwind
  compiled live) with selection, hover, inline text editing, drag-and-drop
  insertion, and a synchronized document outline.
- **Tailwind-first styling** — the inspector maps CSS properties to valid
  Tailwind utilities: layout, spacing, typography, colors, backgrounds,
  borders, effects, responsive breakpoints (`sm…2xl`) and state variants
  (`hover:`, `focus:`, `dark:` …). Unknown/arbitrary classes are preserved.
- **Reusable components** — turn any selection into a named component with
  editable text properties; instances update together.
- **Code when you want it** — HTML/CSS/JS editors (CodeMirror 6) with explicit
  Apply; the visual model and source never overwrite each other silently.
- **Real projects** — multi-page, assets, design tokens, Google Fonts, safelist,
  autosave recovery snapshots, undo/redo with coalesced transactions.
- **Real export** — semantic HTML + `assets/main.css` compiled by Tailwind's
  own v4 compiler on your machine + local assets, atomically written to a
  destination you choose.

## Prerequisites

- macOS 14+ (arm64), Xcode command line tools
- [Node.js](https://nodejs.org/) 20+
- [Rust](https://rustup.rs/) 1.85+ (for `edition = "2024"`)
- pnpm (`corepack enable`)

## Setup

```bash
pnpm install          # installs deps, copies the Tailwind browser runtime
pnpm tauri dev        # launch the desktop app in development
```

## Testing

```bash
pnpm typecheck        # strict TypeScript check
pnpm test             # unit + integration tests (Vitest)
pnpm test:e2e         # Playwright checks on generated sites
```

## Build

```bash
pnpm tauri build      # produces src-tauri/target/release/bundle/{app,dmg}
```

Latest verified build: `Tailwind Studio.app` (6.04 MiB) +
`Tailwind Studio_0.1.0_aarch64.dmg` (4.78 MiB).

## Documentation

- `AGENTS.md` — persistent engineering instructions
- `docs/architecture/decisions.md` — ADRs
- `docs/development/implementation-status.md` — milestone/feature status
- `docs/testing/` — test plan & results
- `docs/release/known-limitations.md` — honest limitations + alternatives

## Project format

A project is a directory `<Name>.tws/`:

```
Name.tws/
  project.json     # the full project document (schemaVersion 1)
  assets/          # images, fonts, other files
  .recovery/       # autosave snapshots
```

Exports are always written to a **separate** destination and never modify the
project.

## Status

Milestones 0–6 implemented (research, shell, document model + canvas, Tailwind
styling engine, projects + code editor, components, import/preview/export).
See `docs/development/implementation-status.md` for verified status and known
limitations.
