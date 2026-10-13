# Tailwind Studio — User Guide

## Getting started

1. Launch **Tailwind Studio**.
2. On the welcome screen, name your project and click **Create project**.
3. Use **File → Save** (⌘S) to choose where the `<Name>.tws` project folder
   is created.

## The workspace

```
┌───────────────────────────────────────────────────────────┐
│ Title bar (project name + edit state)                     │
├───────────────────────────────────────────────────────────┤
│ Toolbar: New/Open/Save · Preview · Devices · Zoom · Export│
├──────────┬──────────────────────────────────┬─────────────┤
│ Left     │ Canvas (your page)               │ Right       │
│ panel    │                                  │ panel       │
│          ├──────────────────────────────────┤  Design     │
│ Components│ Code editor: HTML / CSS / JS   │  Attributes │
│ Outline  │   (bottom panel)                 │  Code       │
│ Files    │                                  │             │
├──────────┴──────────────────────────────────┴─────────────┤
│ Status bar: save state, page info, selection, messages    │
└───────────────────────────────────────────────────────────┘
```

Panels can be resized (drag the dividers) and collapsed (View menu).

## Building a page

### Inserting content

- **Drag** a component from the Components panel onto the canvas — a blue
  insertion line shows where it will land and invalid drops are rejected.
- **Click** a component to insert it at the current selection.
- Press **⌘K** for the command palette: type a component or command name.

### Selecting and editing

| Action | How |
|---|---|
| Select | Click the element on the canvas (or in the Outline) |
| Select parent | ⌥+click, or press **Esc** |
| Multi-select | ⇧ or ⌘+click |
| Edit text | Double-click the element and type (Esc cancels) |
| Duplicate | ⌘D |
| Delete | ⌫ |
| Copy / paste | ⌘C / ⌘V |
| Undo / redo | ⌘Z / ⇧⌘Z |
| Create reusable component | Select → Components panel → right panel "Create component from selection…" is in the command palette, or select elements and run the palette command |
| Rename in outline | Double-click the element in the Outline |

### Styling (Design tab)

The Design tab edits **Tailwind utilities** for the selected element:

1. Pick a section: Layout, Sizing, Spacing, Typography, Background, Border,
   Effects.
2. Spacing and radius have a **side selector** (All / X / Y / T / R / B / L).
   Setting one side keeps the other sides correct automatically.
3. Use the **variant chips** to edit `sm md lg xl 2xl` breakpoints or
   `hover focus focus-visible active disabled dark` states — the chip you
   select is where new classes are written.
4. Values not on the scale? Type arbitrary values (`13px`, `50%`,
   `#ff0000`, `repeat(3,minmax(0,1fr))`).

The **Attributes** tab edits raw attributes (id, href, src, alt, role,
aria-*, data-*) and the raw class list — edits sync with the Design tab.

### Resizing elements

Select an `<img>`/`<video>`/sized element and drag the blue handle at its
bottom-right corner (⇧ keeps the aspect ratio; arrow keys resize when the
handle is focused). Sizes are written as `w-[640px]`-style utilities.

## Pages, files and assets (Files tab)

- **Pages**: click to switch, duplicate, set as homepage, or delete.
- **Assets**: import images/fonts with **+**, double-click to rename
  (references are updated automatically), insert into the page, or delete.
- **Components**: manage reusable components and sync instances.
- The issues button at the bottom runs the health check.

## Design tokens and fonts

**Toolbar → Settings**:

- **Colors & theme**: theme tokens (e.g. `brand-500`) that become
  `bg-brand-500` / `text-brand-500` utilities.
- **Fonts**: theme font tokens and Google Fonts.
- **CSS**: the Tailwind entry stylesheet, safelist classes, global CSS/JS.
- **Pages**: page names, file names, homepage, hide-from-export.

## Previewing

- The canvas shows your page at **desktop / tablet / mobile** widths with a
  zoom control.
- **Preview** (⇧⌘P) runs page links and JavaScript, like a real site; press
  it again to return to editing.

## Checking your work

**Issues** (toolbar) audits accessibility and structure: alt text, link and
button labels, duplicate ids, heading hierarchy, form labels, inline styles.
Click any finding to jump to the element.

## Importing an existing site

**File → Import HTML Site…**

- **From a folder**: HTML files become pages; referenced local images,
  stylesheets, scripts and fonts are copied into the project and references
  are rewritten. Unresolved references are listed afterwards.
- **Paste HTML**: import one or more pasted documents.

Unsupported markup is preserved (custom elements, scripts, comments) rather
than discarded — those regions are edited as code.

## Saving, autosave and recovery

- **⌘S** saves `project.json` atomically (a `.bak` of the previous version is
  kept). The title bar shows your edit state.
- Every 20 seconds while there are unsaved changes, a recovery snapshot is
  written to `.recovery/`. If the app closes unexpectedly, reopening the
  project offers to restore it.

## Exporting your website

**Toolbar → Export** (⌘E):

1. Choose a **destination folder**.
2. Options: minify CSS/HTML, copy only referenced assets, export labels as
   HTML comments, root-absolute asset paths, and a website URL (enables
   `sitemap.xml` + `robots.txt`).
3. Click **Export**. You get a file manifest and warnings, and can reveal
   the result in Finder.

The output is a standard static site: `index.html` (+ per-page HTML),
`assets/main.css` compiled by Tailwind itself, `assets/app.js`, and your
assets. Serve the folder with any static host.

## Spacing & box model

- Select an element → **drag the blue edge handles** to change padding or
  margin. Use the **Pad/Mar** toggle under the selection to switch which one
  the handles change. Each drag is one undo step.
- **Toolbar → Box model**: hover elements to see their margin (orange),
  padding (blue) and border (yellow) boxes.

## Fonts & tokens

- **Tokens tab** (right panel): manage colors, spacing, fonts and CSS
  variables; every token becomes a usable utility (e.g. `p-gutter`,
  `bg-ocean`, `text-(--shadow-card)`). Colors (and color CSS variables) use a
  full color picker — native color well, hex field, presets and the Tailwind
  palette; spacing uses a number + unit picker.
- **Browse Google Fonts** (Tokens tab or Settings → Fonts): search 70 popular
  families with live previews; add a font or a matching `font-*` token.

## Page templates

- **Files tab → +**: create a page from 7 full-page templates (landing, about,
  contact, pricing, blog, docs, 404) instead of a blank page.

## Animations

- **Animation tab**: 12 presets with duration, delay, easing, iterations,
  direction and trigger (**on load / on scroll / on hover / on focus**).
  On-scroll animations use an IntersectionObserver and ship with exports.

## Preview & workspace

- **Toolbar → Open in browser**: builds the project, serves it on
  `http://127.0.0.1:41731/` and opens your default browser. While a preview is
  running, edits rebuild and the browser **reloads automatically** (about half
  a second after you stop changing things). "Stop" ends the preview server.
- **⌘F**: find & replace across classes and attributes (per page or project).
- **⌘/**: shortcuts cheat-sheet. **Components dialog** (Files tab → Components):
  export/import `.twcomp` component files.
- Group/peer patterns: mark an ancestor as `group` (or sibling as `peer`)
  in the Design tab, then use the `group-hover:` / `peer-focus:` variant chips.

## Keyboard shortcuts

| Shortcut | Action |
|---|---|
| ⌘N / ⌘O / ⌘S | New / Open / Save |
| ⌘E | Export website |
| ⌘Z / ⇧⌘Z | Undo / Redo |
| ⌘D | Duplicate selection |
| ⌫ | Delete selection |
| ⌘C / ⌘V | Copy / Paste |
| Esc | Select parent |
| ⌘K | Command palette |
| ⇧⌘P | Toggle preview mode |
| F | Check for issues |

## Troubleshooting

- **Nothing renders on the canvas** — the Tailwind runtime is bundled with the
  app; if you replaced `public/tailwind-browser.js`, re-run `pnpm install`.
- **A save fails** — the message bar explains why (permissions, disk space).
  Your work stays in the recovery snapshots.
- **Classes look different in a real browser** — the canvas uses WebKit; the
  exported CSS is identical, but test critical pages in your target browser.
