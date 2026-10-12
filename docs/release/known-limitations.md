# Known Limitations

Honest list of current limitations, why they exist, and the realistic
alternative for each. Nothing here is hidden behind the UI.

## Styling / Tailwind

1. **JS-based Tailwind plugins are not supported.**
   Why: Tailwind's compiler runs inside the app's WebKit engine
   (`@tailwindcss/browser`, the same v4.3.3 code as the npm package); the
   Node plugin API cannot execute there. CSS/theme customization
   (`@theme`, custom utilities in the entry CSS, `@source` safelist) works
   fully.
   Alternative: export the site and run the official Tailwind CLI
   (`npx @tailwindcss/cli -i src/input.css -o assets/main.css --minify`) with
   your JS plugin; the HTML output is standard. The project's entry CSS is
   editable in Settings → CSS so it can be used as the CLI input.
2. **Group/peer variants are not one-click.**
   Alternative: add the `group`/`peer` marker class (Attributes tab), then
   use the variant chips — `group-hover:` etc. utilities parse and round-trip.
3. **No margin/padding drag handles on the canvas.**
   Alternative: inspector sizing + spacing controls with per-side selection
   and responsive variants cover the same values. (Element resize *handles*
   ARE implemented for media/sized elements — see the user guide.)
4. **SASS is not supported.** The project uses plain CSS + Tailwind.
5. **Animation timeline (scroll/hover/load keyframes) not implemented.**
   Transition/transform utilities and arbitrary CSS are available; import of
   existing `@keyframes` in page CSS works.

## Canvas / editing

6. **WebKit rendering, not Chromium.** All modern CSS used by Tailwind v4 is
   supported; obscure engine-specific rendering may differ from Chrome.
7. **Canvas assets are inlined as data URLs** (srcdoc iframe) — very large
   images can make canvas renders slower; the exported site uses real files.
8. **Panel rearrangement between the left/right sidebars is limited to
   resizing/collapsing** (custom layout persistence is not implemented).
9. **Component export/import as portable files** — components live inside the
   project file; there is no `.twcomp` sharing format yet.

## Projects / files

9. **One `.tws` project per directory; no multi-window editing.**
10. **Project file edits by external tools are not watched** — reload the
    project (File → Open) if `project.json` changes outside the app.
11. **Asset optimization (compression/format conversion) is not implemented.**


## Import / export

13. **Import assumes static HTML.** React/Vue apps import as editable HTML +
    preserved code regions, not as component trees (documented behavior; the
    importer never claims more).
14. **No export scripts / custom export selection / sitemap / asset URL
    versioning / absolute paths.** The output is a standard static site, so
    standard post-processing tools apply.
15. **Preview in an external browser** is done by opening the exported site
    from the export dialog (no separate live-preview server window yet).

## Testing

17. **Packaged-app GUI flows are not automated** (native dialogs need a user).
    They are marked "requires manual run" in docs/testing/test-results.md.
    The e2e suite covers the engine, export pipeline and UI shell in a browser
    harness instead.
18. **History performance on very large documents** is measured (≈6ms per
    transaction at ~1800 elements) but not benchmarked on low-end hardware.
