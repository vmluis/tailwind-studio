# Tailwind Studio

A macOS application for building static websites visually with Tailwind CSS.
Components are dragged onto a canvas that renders the real page, properties are
edited in an inspector that writes valid Tailwind utilities, and the underlying
HTML/CSS/JS stays available when a class is not enough. The result exports as a
plain static site whose stylesheet is compiled by Tailwind itself from the
content that is actually used.

[Download for macOS](https://github.com/vmluis/tailwind-studio/releases/latest) ·
[Watch the 20-second demo](https://github.com/vmluis/tailwind-studio/releases/download/v0.1.0/tailwind-studio-demo.mp4) ·
[User guide](docs/user/user-guide.md) · [Tests](https://github.com/vmluis/tailwind-studio/actions/workflows/ci.yml)

![The workspace in dark mode: component library, live canvas, inspector and code editor](docs/screenshots/screenshot-workspace-dark.png)

## What it does

- **Visual editing.** The canvas renders the real page with Tailwind compiled
  live. Selection, hover, inline text editing, drag and drop from the library,
  and a document outline that stays in sync with the canvas.
- **Tailwind-first inspector.** Layout, spacing, typography, colour,
  background, borders and effects are edited as utilities: breakpoints
  (`sm`…`2xl`) and states (`hover:`, `focus:`, `dark:` …). Classes it does not
  understand are preserved, never rewritten.
- **Code when you need it.** HTML, CSS and JS editors (CodeMirror 6) with an
  explicit Apply. The visual model and the source never overwrite each other
  silently.
- **Reusable components.** Any selection can become a named component with
  editable text properties; instances update together.
- **Real projects.** Several pages, assets, design tokens, Google Fonts and a
  safelist, with undo/redo across coalesced edits and autosave recovery
  snapshots.
- **Real export.** Semantic HTML, local assets and an `assets/main.css`
  compiled on the machine, written atomically to the destination you choose.

The whole interface switches between dark and light, and the canvas preview
follows, so a page can be designed in the mode it will be read in.

| Light mode | Welcome screen |
| --- | --- |
| ![The same workspace in light mode](docs/screenshots/screenshot-workspace-light.png) | ![Creating a project](docs/screenshots/screenshot-welcome.png) |

## How it works

The editor keeps a structured document — stable ids, an attribute map, ordered
class tokens and component metadata — as the single source of truth. The canvas,
outline, inspector, code editor and export are all projections of that model;
the rendered DOM is never edited directly. That is what makes changing a
breakpoint or a variant a model operation instead of a DOM patch, and what keeps
the code editor and the canvas honest with each other.

The Tailwind v4 browser build (`@tailwindcss/browser`, the same code as the npm
package) runs inside the app's WebKit view, so the canvas and the exported
stylesheet go through the same compiler. Choices and their trade-offs are
recorded in [`docs/architecture/decisions.md`](docs/architecture/decisions.md).

The Rust side is a small trust boundary: file reads, writes, asset imports and
renames go through commands that validate paths against a home/Volumes/tmp
scope, reject traversal and write atomically. The web layer cannot touch the
filesystem on its own.

## Projects and export

A project is a directory:

```
Portfolio.tws/
  project.json     # the whole document (schemaVersion 1)
  assets/          # images and fonts
  .recovery/       # autosave snapshots
```

Export always writes to a separate destination and never modifies the project:
`index.html` and the other pages, `assets/` and a compiled `assets/main.css`.
The output is a normal static site.

## Requirements

- macOS 14+ (arm64) and the Xcode command line tools
- Node.js 20+ and pnpm (`corepack enable`)
- Rust 1.85+ for `edition = "2024"`

## Running it

```sh
pnpm install        # installs dependencies and copies the Tailwind browser runtime
pnpm tauri dev      # the desktop app in development
```

A release bundle is built with `pnpm tauri build`, leaving the app and the dmg
in `src-tauri/target/release/bundle/`. The last verified build was 6.6 MiB for
the app and 3.2 MiB for the dmg.

The published dmg is ad-hoc signed, not notarised, so macOS asks before opening
it the first time: right-click the app and choose Open.

The frontend also runs in a plain browser at `http://localhost:1420`
(`pnpm dev`) for the parts that do not need the filesystem.

## Testing

```sh
pnpm typecheck      # strict TypeScript
pnpm test           # 205 unit and integration tests (Vitest)
pnpm test:e2e       # 16 Playwright specs, 49 tests (Chromium and WebKit)
```

The E2E suite covers the shell and welcome flow, drag and drop on the canvas,
the inspector and its variants, the code editor, components, outline, preview,
import, export rendering and Tailwind class compliance. On the Rust side,
`cargo test` runs 19 tests around path validation and the file commands.

## Status

The app is usable end to end: create a multi-page project, lay out and style it,
edit the code where needed, preview and export. Current limits, with the reason
and the workaround for each, are in
[`docs/release/known-limitations.md`](docs/release/known-limitations.md) — for
example, JavaScript-based Tailwind plugins cannot run inside the app's WebKit
compiler, so a site that needs one is exported and rebuilt with the Tailwind
CLI. The [user guide](docs/user/user-guide.md) walks through the interface.

## License

AGPL-3.0. See [LICENSE](LICENSE).
