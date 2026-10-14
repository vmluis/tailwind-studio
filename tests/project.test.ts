import { describe, expect, it } from "vitest";
import {
  createProject,
  validateProject,
  migrateProject,
  buildThemeCss,
  buildSafelistCss,
} from "../src/core/project";
import { SCHEMA_VERSION } from "../src/core/types";
import { minifyCss, findReferencedAssets, findAssetsInCss, wrapLabels, makePathsAbsolute } from "../src/core/export";
import { inlineAssetUrls, referencedAssetNames } from "../src/state/assets";
import { buildDocument } from "../src/core/buildDoc";
import { insertHtmlIntoProject, insertComponentIntoProject } from "./helpers";
import { useStore } from "../src/state/store";
import { importHtmlFiles, findLocalRefs } from "../src/core/import";
import { tailwindEntryCss } from "../src/core/buildDoc";
import { serializeBodyContent } from "../src/core/serialize";
import { parseFragment } from "../src/core/parse";

describe("project lifecycle", () => {
  it("creates a project with one home page", () => {
    const project = createProject("My Site");
    expect(project.schemaVersion).toBe(SCHEMA_VERSION);
    expect(project.pages.length).toBe(1);
    expect(project.pages[0]!.fileName).toBe("index.html");
    expect(project.homepageId).toBe(project.pages[0]!.id);
    expect(project.settings.inputCss).toContain('@import "tailwindcss"');
  });

  it("validates and repairs broken projects", () => {
    const project = createProject("Broken");
    delete (project as unknown as Record<string, unknown>)["homepageId"];
    const { project: fixed, issues } = validateProject(project);
    expect(fixed).not.toBeNull();
    expect(fixed!.homepageId).toBe(fixed!.pages[0]!.id);
    expect(issues.some((i) => i.level === "warning")).toBe(true);
  });

  it("rejects projects with no pages", () => {
    const { project, issues } = validateProject({ schemaVersion: 1, pages: [] });
    expect(project).toBeNull();
    expect(issues[0]!.level).toBe("error");
  });

  it("migrates schema versions", () => {
    const project = createProject("Old");
    project.schemaVersion = 0;
    const { migrated, notes } = migrateProject(project);
    expect(migrated).toBe(true);
    expect(notes.length).toBe(1);
    expect(project.schemaVersion).toBe(SCHEMA_VERSION);
  });

  it("builds the theme css from tokens", () => {
    const project = createProject("Tokens");
    const css = buildThemeCss(project);
    expect(css).toContain("--color-brand-500: #3b82f6");
  });

  it("builds safelist css", () => {
    const project = createProject("Safe");
    project.settings.safelist = ["lg:grid-cols-3", "bg-red-500"];
    expect(buildSafelistCss(project)).toContain('"lg:grid-cols-3"');
  });

  it("creates unique page file names when duplicating", () => {
    useStore.getState().newProject("Pages");
    useStore.getState().addPage("About");
    const first = useStore.getState().activePage()!;
    useStore.getState().duplicatePage(first.id);
    const names = useStore.getState().project!.pages.map((p) => p.fileName);
    expect(new Set(names).size).toBe(names.length);
  });
});

describe("document building", () => {
  it("builds a canvas document with editor hooks and a tailwind entry", () => {
    const project = createProject("Doc");
    const page = project.pages[0]!;
    page.root.children.push({
      id: "test-node",
      tag: "h1",
      attrs: {},
      classes: ["text-3xl"],
      children: [{ id: "t", tag: "#text", attrs: { value: "Hi" }, classes: [], children: [] }],
    });
    const doc = buildDocument({
      project,
      page,
      context: "canvas",
      bodyHtml: '<h1 data-tw-id="test-node" class="text-3xl">Hi</h1>',
    });
    expect(doc).toContain('type="text/tailwindcss"');
    // Runtime + bridge load as external same-origin scripts (ADR-010).
    expect(doc).toContain('<script src="/tailwind-browser.js"></script>');
    expect(doc).toContain('<script src="/canvas-bridge.js"></script>');
    expect(doc).toContain('lang="en"');
  });

  it("builds an export document that links the compiled css and omits ids", () => {
    const project = createProject("Export");
    const doc = buildDocument({
      project,
      page: project.pages[0]!,
      context: "export",
      bodyHtml: '<h1 class="text-3xl">Hi</h1>',
      cssHref: "assets/main.css",
    });
    expect(doc).toContain('<link rel="stylesheet" href="assets/main.css">');
    expect(doc).not.toContain("data-tw-id");
    expect(doc).not.toContain("//runtime");
  });

  it("entry css includes the dark custom variant", () => {
    const project = createProject("Dark");
    const css = tailwindEntryCss(project);
    expect(css).toContain("@custom-variant dark");
    expect(css).toContain('@import "tailwindcss"');
  });
});

describe("export helpers", () => {
  it("finds referenced assets in trees and css", () => {
    const project = createProject("Assets");
    project.assets = [
      { id: "a1", name: "logo.png", kind: "image" },
      { id: "a2", name: "font.woff2", kind: "font" },
    ];
    const tree = {
      id: "r",
      tag: "body",
      attrs: {},
      classes: [],
      children: [
        { id: "i", tag: "img", attrs: { src: "logo.png" }, classes: [], children: [] },
      ],
    };
    const used = findReferencedAssets(tree, new Set(project.assets.map((a) => a.name)));
    expect([...used]).toEqual(["logo.png"]);
    const cssUsed = findAssetsInCss("@font-face { src: url(font.woff2); }", new Set(["font.woff2"]));
    expect([...cssUsed]).toEqual(["font.woff2"]);
  });

  it("finds assets referenced from class url() and style url()", () => {
    // Fondos bg-[url(...)] y estilos en línea deben copiarse en la exportación.
    const project = createProject("Url Refs");
    project.assets = [{ id: "a1", name: "hero.jpg", kind: "image" }];
    const tree = {
      id: "r",
      tag: "body",
      attrs: { style: "background-image: url(hero.jpg)" },
      classes: [],
      children: [
        {
          id: "d",
          tag: "div",
          attrs: {},
          classes: ["bg-[url(hero.jpg)]", "p-4"],
          children: [],
        },
      ],
    };
    const used = findReferencedAssets(tree, new Set(["hero.jpg"]));
    expect([...used]).toEqual(["hero.jpg"]);
    expect(referencedAssetNames(project)).toEqual([]); // sin páginas que referencien
    project.pages[0]!.root = tree as never;
    expect(referencedAssetNames(project)).toEqual(["hero.jpg"]);
  });

  it("rewrites url() asset references for the canvas and for absolute paths", () => {
    const project = createProject("Url Inline");
    project.assets = [{ id: "a1", name: "hero.jpg", kind: "image" }];
    const html = '<div class="bg-[url(hero.jpg)]" style="background:url(hero.jpg)"></div>';
    const absolute = makePathsAbsolute(html, ["hero.jpg"]);
    expect(absolute).toContain("bg-[url(/hero.jpg)]");
    expect(absolute).toContain("background:url(/hero.jpg)");
    // inlineAssetUrls sustituye por data URL cuando el asset está en caché.
    const before = inlineAssetUrls(html, project, "/tmp/x");
    expect(before).toBe(html); // sin caché: se deja tal cual
  });

  it("minifies css without changing meaning", () => {
    const min = minifyCss("/* c */ .a {\n  color: red;\n}\n.b { color: blue }");
    expect(min).toBe(".a{color:red}.b{color:blue}");
  });

  it("keeps string and url() contents intact when minifying", () => {
    // Regresión INC-08: la versión anterior colapsaba también dentro de
    // cadenas y url(), corrompiendo valores legítimos.
    const css =
      'a[data-x="b, c"] { content: "hello, world"; background: url(data:image/png;base64,AA==); font-family: "My, Font", serif }';
    const min = minifyCss(css);
    expect(min).toContain('content:"hello, world"');
    expect(min).toContain("url(data:image/png;base64,AA==)");
    expect(min).toContain('"My, Font",serif');
    expect(min).toContain('a[data-x="b, c"]');
  });

  it("keeps descendant selectors and media queries readable", () => {
    const min = minifyCss("@media (min-width: 40rem) { .a .b > .c { color: red } }");
    expect(min).toBe("@media (min-width: 40rem){.a .b>.c{color:red}}");
  });
});

describe("store editing flows", () => {
  it("inserts a component into the page and selects it", () => {
    const state = useStore.getState();
    state.newProject("Flow Test");
    state.insertLibraryComponent("hero");
    const page = useStore.getState().activePage()!;
    expect(page.root.children.length).toBe(1);
    expect(page.root.children[0]!.tag).toBe("section");
    expect(useStore.getState().selectedIds.length).toBe(1);
  });

  it("undo and redo restores documents", () => {
    const state = useStore.getState();
    state.newProject("Undo Test");
    state.insertLibraryComponent("heading-1");
    const withHeading = useStore.getState().activePage()!.root.children.length;
    expect(withHeading).toBe(1);
    state.deleteSelected();
    expect(useStore.getState().activePage()!.root.children.length).toBe(0);
    state.undo();
    expect(useStore.getState().activePage()!.root.children.length).toBe(1);
    state.redo();
    expect(useStore.getState().activePage()!.root.children.length).toBe(0);
  });

  it("creates a component definition and inserts instances", () => {
    const state = useStore.getState();
    state.newProject("Components");
    state.insertLibraryComponent("card");
    const nodeId = useStore.getState().selectedIds[0]!;
    state.select([nodeId]);
    const def = state.createComponentFromSelection("My Card");
    expect(def).not.toBeNull();
    expect(useStore.getState().project!.components.length).toBe(1);
    state.clearSelection();
    state.insertComponentInstance(def!.id);
    const page = useStore.getState().activePage()!;
    const instances = page.root.children.filter((c) => c.componentInstanceId === def!.id);
    expect(instances.length).toBe(2);
  });

  it("detaches an instance", () => {
    const state = useStore.getState();
    state.newProject("Detach");
    state.insertLibraryComponent("card");
    const id = useStore.getState().selectedIds[0]!;
    state.select([id]);
    const def = state.createComponentFromSelection("Card")!;
    state.clearSelection();
    state.insertComponentInstance(def.id);
    const page = useStore.getState().activePage()!;
    const instance = page.root.children.find((c) => c.componentInstanceId)!;
    state.detachInstance(instance.id);
    const after = useStore.getState().activePage()!;
    expect(after.root.children.find((c) => c.id === instance.id)?.componentInstanceId).toBeUndefined();
  });

  it("refuses to insert block elements into phrasing-only parents", () => {
    // Regresión INC-05: la inserción no validaba el modelo de contenido y
    // creaba HTML inválido en silencio (p. ej. un <div> dentro de <p>).
    const state = useStore.getState();
    state.newProject("Nesting");
    state.insertHtml("<p>texto</p>", undefined, { kind: "append" });
    const pId = useStore.getState().selectedIds[0]!;
    const before = useStore.getState().activePage()!.root.children[0]!.children.length;
    useStore.getState().insertHtml("<div>bloque</div>", pId, { kind: "append" });
    const after = useStore.getState().activePage()!.root.children[0]!.children.length;
    expect(after).toBe(before); // inserción rechazada
    expect(useStore.getState().statusMessage?.kind).toBe("error");
  });

  it("edits raw html back into the document", () => {
    const state = useStore.getState();
    state.newProject("Html Sync");
    const ok = useStore.getState().applyPageHtml("<html><body><h2 class=\"text-xl\">Edited</h2></body></html>");
    expect(ok).toBe(true);
    const page = useStore.getState().activePage()!;
    expect(page.root.children[0]?.tag).toBe("h2");
    expect(page.root.children[0]?.classes).toEqual(["text-xl"]);
  });
});

describe("import", () => {
  it("imports html files into pages with home detection", () => {
    const project = createProject("Imported");
    const result = importHtmlFiles(
      [
        { name: "about.html", content: "<html><head><title>About</title></head><body><p>About us</p></body></html>" },
        { name: "index.html", content: "<html><head><title>Home</title></head><body><h1>Home</h1></body></html>" },
      ],
      project,
    );
    expect(result.pages.length).toBe(2);
    expect(project.homepageId).toBe(result.pages.find((p) => p.fileName === "index.html")!.id);
    expect(project.pages.length).toBe(3);
  });

  it("reports unresolved local refs", () => {
    const project = createProject("Unresolved");
    const result = importHtmlFiles(
      [{ name: "index.html", content: '<html><body><img src="missing.png"></body></html>' }],
      project,
    );
    expect(result.unresolvedRefs.length).toBe(1);
    expect(result.unresolvedRefs[0]).toContain("missing.png");
  });

  it("collects local refs but skips external ones", () => {
    const root = {
      id: "body",
      tag: "body",
      attrs: {},
      classes: [],
      children: [
        { id: "x", tag: "img", attrs: { src: "a.png" }, classes: [], children: [] },
        { id: "y", tag: "img", attrs: { src: "https://x.com/b.png" }, classes: [], children: [] },
        { id: "z", tag: "a", attrs: { href: "page.html" }, classes: [], children: [] },
      ],
    };
    expect(findLocalRefs(root as never)).toEqual(["a.png", "page.html"]);
  });
});

describe("test helpers", () => {
  it("inserts raw html and components into a project", () => {
    const project = createProject("Helpers");
    const node = insertHtmlIntoProject(project, "<p>Hello</p>");
    expect(node.tag).toBe("p");
    const card = insertComponentIntoProject(project, "card");
    expect(card.tag).toBe("div");
  });
});

describe("export extras", () => {
  it("wraps labelled nodes in export comments", () => {
    const project = createProject("Labels");
    const { nodes } = parseFragment('<section><h1>Hi</h1></section>');
    project.pages[0]!.root.children = nodes;
    project.pages[0]!.root.children[0]!.label = "Hero";
    const html = serializeBodyContent(project.pages[0]!.root, { includeIds: true });
    const wrapped = wrapLabels(project.pages[0]!.root, html).replace(/ data-tw-id="[^"]*"/g, "");
    expect(wrapped).toContain("<!-- Start: Hero -->");
    expect(wrapped).toContain("<!-- End: Hero -->");
    expect(wrapped).not.toContain("data-tw-id");
  });

  it("sanitizes labels that would break out of the export comment", () => {
    // Regresión INC-07: una etiqueta con `-->` cerraba el comentario e
    // inyectaba marcado en el sitio exportado.
    const project = createProject("Evil Labels");
    const { nodes } = parseFragment("<section><h1>Hi</h1></section>");
    project.pages[0]!.root.children = nodes;
    project.pages[0]!.root.children[0]!.label = "Hero --> <script>alert(1)</script>";
    const html = serializeBodyContent(project.pages[0]!.root, { includeIds: true });
    const wrapped = wrapLabels(project.pages[0]!.root, html).replace(/ data-tw-id="[^"]*"/g, "");
    // La etiqueta no puede contener `-->`, así que el comentario queda cerrado
    // por nuestro propio marcador y el script aparece solo como texto.
    expect(wrapped).not.toMatch(/<!-- Start: Hero --> <script>/);
    expect(wrapped.match(/-->/g)?.length).toBe(2); // exactamente Start + End
    expect(wrapped).not.toContain("<script>"); // el marcado nunca entra en la exportación
  });

  it("rewrites asset paths to root-absolute", () => {
    const html = '<img src="logo.png"><a href="logo.png">x</a><img src="https://x.com/y.png">';
    const out = makePathsAbsolute(html, ["logo.png"]);
    expect(out).toContain('<img src="/logo.png">');
    expect(out).toContain('<a href="/logo.png">x</a>');
    expect(out).toContain('src="https://x.com/y.png"');
  });
});

describe("tokens", () => {
  it("emits spacing and css-variable tokens into the theme", () => {
    const project = createProject("Tokens");
    project.settings.themeSpacing = [{ name: "gutter", value: "2.5rem" }];
    project.settings.themeVars = [{ name: "brand-shadow", value: "0 4px 12px rgb(0 0 0 / 0.15)" }];
    const css = buildThemeCss(project);
    expect(css).toContain("--spacing-gutter: 2.5rem");
    expect(css).toContain("--brand-shadow: 0 4px 12px rgb(0 0 0 / 0.15)");
  });

  it("rejects dangerous token names and values", () => {
    const project = createProject("Evil");
    project.settings.themeVars = [
      { name: "ok", value: "red" },
      { name: "bad; } * { color: red", value: "x" },
      { name: "bad2", value: "red; } body { display: none" },
    ];
    const css = buildThemeCss(project);
    expect(css).toContain("--ok: red;");
    // The malicious names are rejected outright.
    const lines = css.split("\n");
    expect(lines.some((l) => l.includes("bad;"))).toBe(false);
    // The malicious value cannot break out of its declaration.
    const bad2Lines = lines.filter((l) => l.includes("bad2"));
    for (const l of bad2Lines) {
      expect(l.includes("}")).toBe(false);
      expect(l.includes("{")).toBe(false);
      expect(l.includes("*/")).toBe(false);
    }
  });

  it("opens older projects with empty token lists", () => {
    const project = createProject("Old");
    delete (project.settings as unknown as Record<string, unknown>)["themeSpacing"];
    delete (project.settings as unknown as Record<string, unknown>)["themeVars"];
    const { project: fixed } = validateProject(project);
    expect(fixed!.settings.themeSpacing).toEqual([]);
    expect(fixed!.settings.themeVars).toEqual([]);
  });
});

describe("safelist de animaciones on-scroll", () => {
  it("incluye las clases animate-[...] que el runtime añadirá", () => {
    // Las animaciones on-scroll se aplican en tiempo de ejecución: sin
    // incluirlas en el @source inline, Tailwind no compilaría la regla y la
    // animación no se vería en el preview ni en el sitio exportado.
    const project = createProject("Safelist Anim");
    project.pages[0]!.root.children[0] = {
      id: "n1",
      tag: "div",
      attrs: { "data-tw-scroll-anim": "fade-in_0.6s_ease-out_0s_1_normal" },
      classes: [],
      children: [],
    };
    const css = buildSafelistCss(project);
    expect(css).toContain("animate-[fade-in_0.6s_ease-out_0s_1_normal]");
  });

  it("combina el safelist del usuario con las animaciones", () => {
    const project = createProject("Safelist Mix");
    project.settings.safelist = ["lg:grid-cols-3"];
    project.pages[0]!.root.children[0] = {
      id: "n1",
      tag: "section",
      attrs: {},
      classes: [],
      children: [
        { id: "n2", tag: "div", attrs: { "data-tw-scroll-anim": "bounce_1s_ease-in-out_0s_1_normal" }, classes: [], children: [] },
      ],
    };
    const css = buildSafelistCss(project);
    expect(css).toContain("lg:grid-cols-3");
    expect(css).toContain("animate-[bounce_1s_ease-in-out_0s_1_normal]");
  });
});
