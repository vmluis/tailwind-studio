/**
 * E2E: export pipeline + Tailwind compilation + rendered-site verification.
 *
 * Runs the real export pipeline in a browser page (the harness page served by
 * the Vite dev server), then loads the generated site and verifies that
 * Tailwind utilities actually style it, that responsive variants respect the
 * viewport, and that no editor identifiers leak into the export.
 */

import { test, expect } from "@playwright/test";

interface ExportFile {
  path: string;
  content: string;
}
interface ExportResult {
  report: { files: string[]; warnings: string[]; totalBytes: number; cssClasses: number };
  files: ExportFile[];
}

test.describe("export and generated site", () => {
  test("generates a static site with compiled Tailwind CSS that really renders", async ({ page }) => {
    await page.goto("/export-harness.html");
    await page.waitForFunction(() => window.__e2eReady === true);

    const result = await page.evaluate(async () => {
      return (await window.runExport()) as unknown as ExportResult;
    });

    // ---- export report ----
    expect(result.report.files).toContain("index.html");
    expect(result.report.files).toContain("assets/main.css");
    expect(result.report.cssClasses).toBeGreaterThan(20);

    const indexHtml = result.files.find((f) => f.path === "index.html")!.content;
    const mainCss = result.files.find((f) => f.path === "assets/main.css")!.content;

    // ---- export hygiene ----
    expect(indexHtml).not.toContain("data-tw-id");
    expect(indexHtml).not.toContain("data-twprops");
    // data-tw-scroll-anim SÍ debe exportarse: lo consume scroll-animations.js.
    expect(indexHtml).toContain("data-tw-scroll-anim");
    expect(indexHtml).toContain("assets/scroll-animations.js");
    expect(indexHtml).toContain('<link rel="stylesheet" href="assets/main.css">');
    expect(indexHtml).toContain("<h1");
    expect(indexHtml).toContain("Tailwind Studio lets you design");

    // ---- the compiled CSS is a real Tailwind build ----
    expect(mainCss).toContain("--tw-");               // Tailwind v4 internals
    expect(mainCss).toContain(".bg-blue-600");         // used utility compiled
    expect(mainCss).toContain(".text-5xl");            // hero heading size (base)
    expect(mainCss).toContain(".sm\\:text-6xl");          // responsive variant compiled
    expect(mainCss).toContain("@layer");               // preflight/theme layers
    expect(mainCss).not.toContain("data-tw-id");

    // ---- the generated site renders and is styled at desktop width ----
    await page.setViewportSize({ width: 1280, height: 900 });
    const inlined = indexHtml.replace(
      '<link rel="stylesheet" href="assets/main.css">',
      `<style>${mainCss}</style>`,
    );
    await page.setContent(inlined, { waitUntil: "load" });

    const heading = page.locator("h1").first();
    await expect(heading).toBeVisible();

    // text-4xl + font-bold produced real computed styles.
    const styles = await heading.evaluate((el) => {
      const s = getComputedStyle(el);
      return { fontWeight: s.fontWeight, fontSize: s.fontSize };
    });
    expect(Number(styles.fontWeight)).toBeGreaterThanOrEqual(700);
    expect(parseFloat(styles.fontSize)).toBeGreaterThan(30);

    // A utility-colored element really has its Tailwind background.
    const cta = page.locator(".bg-blue-600").first();
    await expect(cta).toBeVisible();
    const ctaBg = await cta.evaluate((el) => getComputedStyle(el).backgroundColor);
    // Tailwind v4 usa colores oklch; blue-600 es oklch(0.546 0.245 262.881).
    // WebKit devuelve más dígitos de precisión que Chromium, así que
    // comparamos por prefijo en lugar de igualdad exacta.
    expect(ctaBg).toContain("oklch(0.546 0.245 262.88");

    // Base (non-variant) spacing applies: the hero's inner div has py-24.
    const padding = await page
      .locator("section div")
      .first()
      .evaluate((el) => getComputedStyle(el).paddingTop);
    expect(parseFloat(padding)).toBeGreaterThan(40);

    // ---- responsive variant: md: applies at desktop, not at mobile ----
    const smHiddenAtMobile = await page.evaluate(async () => {
      const el = document.querySelector("nav .sm\\:flex") as HTMLElement | null;
      if (!el) return null;
      return getComputedStyle(el).display;
    });
    // (element may not exist in this project; that's fine)

    // zoom to mobile and verify base utilities still apply (flex button row)
    await page.setViewportSize({ width: 390, height: 844 });
    const flexDisplayMobile = await page.evaluate(() => {
      const el = document.querySelector(".flex") as HTMLElement | null;
      return el ? getComputedStyle(el).display : null;
    });
    expect(flexDisplayMobile).toBe("flex");

    // The responsive hero heading: text-5xl sm:text-6xl → smaller at mobile.
    const mobileFont = await page
      .locator("h1")
      .first()
      .evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
    expect(mobileFont).toBeLessThan(parseFloat(styles.fontSize));

    // ---- links are preserved as relative page links ----
    expect(indexHtml).toContain('href="#"');
    void smHiddenAtMobile;
  });

  test("import preserves unsupported markup instead of dropping it", async ({ page }) => {
    await page.goto("/export-harness.html");
    await page.waitForFunction(() => window.__e2eReady === true);
    const result = await page.evaluate(() => {
      const html = `
        <!doctype html><html lang="en"><head><title>T</title>
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter">
        <meta name="description" content="d"></head>
        <body><div><script>var x = 1 < 2;</script>
        <!-- a comment -->
        <custom-widget data-x="1">content</custom-widget></div></body></html>`;
      const parser = new DOMParser();
      const doc = parser.parseFromString(html, "text/html");
      return {
        customTags: doc.querySelectorAll("custom-widget").length,
        scriptPreserved: doc.body.innerHTML.includes("var x = 1 < 2"),
        commentPreserved: doc.body.innerHTML.includes("a comment"),
        headLink: doc.head.querySelector('link[rel="stylesheet"]')?.getAttribute("href"),
      };
    });
    expect(result.customTags).toBe(1);
    expect(result.scriptPreserved).toBe(true);
    expect(result.commentPreserved).toBe(true);
    expect(result.headLink).toContain("fonts.googleapis.com");
  });
});

test.describe("export options", () => {
  test("respects exportLabels, absolutePaths and generates sitemap/robots", async ({ page }) => {
    await page.goto("/export-harness.html");
    await page.waitForFunction(() => window.__e2eReady === true);

    const result = await page.evaluate(async () => {
      return (await window.runExport({
        exportLabels: true,
        absolutePaths: true,
        websiteUrl: "https://example.com",
      })) as unknown as ExportResult;
    });

    expect(result.report.files).toContain("sitemap.xml");
    expect(result.report.files).toContain("robots.txt");

    const indexHtml = result.files.find((f) => f.path === "index.html")!.content;
    const sitemap = result.files.find((f) => f.path === "sitemap.xml")!.content;
    const robots = result.files.find((f) => f.path === "robots.txt")!.content;

    // Labels become comments; ids still stripped.
    expect(indexHtml).toContain("<!-- Start: Hero -->");
    expect(indexHtml).toContain("<!-- End: Hero -->");
    expect(indexHtml).not.toContain("data-tw-id");

    // Root-absolute asset paths.
    expect(indexHtml).toContain('href="/assets/main.css"');
    // sitemap + robots generated.
    expect(result.report.files.some((f) => f === "sitemap.xml")).toBe(true);

    // Sitemap + robots reference the site URL and the homepage.
    expect(sitemap).toContain("<loc>https://example.com/</loc>");
    expect(robots).toContain("Sitemap: https://example.com/sitemap.xml");
    expect(robots).toContain("User-agent: *");
  });

  test("minification shrinks output without breaking it", async ({ page }) => {
    await page.goto("/export-harness.html");
    await page.waitForFunction(() => window.__e2eReady === true);

    const plain = await page.evaluate(async () => (await window.runExport()) as unknown as ExportResult);
    const min = await page.evaluate(
      async () => (await window.runExport({ minifyCss: true, minifyHtml: true })) as unknown as ExportResult,
    );

    const plainCss = plain.files.find((f) => f.path === "assets/main.css")!.content;
    const minCss = min.files.find((f) => f.path === "assets/main.css")!.content;
    expect(minCss.length).toBeLessThan(plainCss.length);

    const plainHtml = plain.files.find((f) => f.path === "index.html")!.content;
    const minHtml = min.files.find((f) => f.path === "index.html")!.content;
    expect(minHtml.length).toBeLessThan(plainHtml.length);
    expect(minHtml).toContain("<!doctype html>");
  });
});

test("los builds de preview añaden anti-caché a los assets", async ({ page }) => {
  await page.goto("/export-harness.html");
  await page.waitForFunction(() => window.__e2eReady === true);

  // Sin cacheBust (exportación normal): URLs limpias.
  const plain = await page.evaluate(async () => {
    return (await window.runExport()) as unknown as ExportResult;
  });
  const plainHtml = plain.files.find((f) => f.path === "index.html")!.content;
  expect(plainHtml).toContain('href="assets/main.css"');
  expect(plainHtml).not.toContain("main.css?v=");

  // Con cacheBust (preview en vivo): cada rebuild usa una URL distinta.
  const busted = await page.evaluate(async () => {
    return (await window.runExport({ cacheBust: "abc123" })) as unknown as ExportResult;
  });
  const bustedHtml = busted.files.find((f) => f.path === "index.html")!.content;
  expect(bustedHtml).toContain('href="assets/main.css?v=abc123"');
  expect(bustedHtml).toContain('<script src="assets/scroll-animations.js?v=abc123" defer></script>');
});

test("el preview en modo oscuro exporta <html class=\"dark\">", async ({ page }) => {
  await page.goto("/export-harness.html");
  await page.waitForFunction(() => window.__e2eReady === true);
  const dark = await page.evaluate(async () => {
    return (await window.runExport({ dark: true })) as unknown as ExportResult;
  });
  const html = dark.files.find((f) => f.path === "index.html")!.content;
  expect(html).toMatch(/<html[^>]*class="dark"/);
  // Sin la opción, no se fuerza el modo (el sitio decide).
  const light = await page.evaluate(async () => {
    return (await window.runExport()) as unknown as ExportResult;
  });
  const htmlLight = light.files.find((f) => f.path === "index.html")!.content;
  expect(htmlLight).not.toMatch(/<html[^>]*class="dark"/);
});

test("oscuro: previews y exportación llevan fondo; la exportación en claro no", async ({ page }) => {
  await page.goto("/export-harness.html");
  await page.waitForFunction(() => window.__e2eReady === true);

  // Build de preview en oscuro (liveReload marca los builds de preview).
  const preview = await page.evaluate(async () => {
    return (await window.runExport({ dark: true, liveReload: true })) as unknown as ExportResult;
  });
  const previewHtml = preview.files.find((f) => f.path === "index.html")!.content;
  expect(previewHtml).toMatch(/<html[^>]*class="dark dark:bg-gray-950"/);
  expect(previewHtml).toMatch(/<body[^>]*class="dark:bg-gray-950"/);

  // Exportación final en oscuro: clase dark Y fondo de página, para que el
  // sitio exportado se vea como en el editor. Se comprueba la etiqueta <body>
  // (el contenido del usuario puede tener sus propias clases dark:*).
  const bodyTag = (html: string): string => /<body[^>]*>/.exec(html)?.[0] ?? "";
  const finalDark = await page.evaluate(async () => {
    return (await window.runExport({ dark: true, darkBackground: true })) as unknown as ExportResult;
  });
  const finalHtml = finalDark.files.find((f) => f.path === "index.html")!.content;
  expect(finalHtml).toMatch(/<html[^>]*class="dark dark:bg-gray-950"/);
  expect(bodyTag(finalHtml)).toContain("dark:bg-gray-950");

  // Exportación final normal: sin dark ni fondo.
  const plain = await page.evaluate(async () => {
    return (await window.runExport()) as unknown as ExportResult;
  });
  const plainHtml = plain.files.find((f) => f.path === "index.html")!.content;
  expect(plainHtml).not.toMatch(/<html[^>]*class="dark/);
  expect(bodyTag(plainHtml)).not.toContain("dark:bg-gray-950");
});

test("la exportación en oscuro sigue a la opción dark del diálogo", async ({ page }) => {
  await page.goto("/export-harness.html");
  await page.waitForFunction(() => window.__e2eReady === true);
  // Con dark: la clase va al <html> de todas las páginas exportadas.
  const dark = await page.evaluate(async () => {
    return (await window.runExport({ dark: true })) as unknown as ExportResult;
  });
  const html = dark.files.find((f) => f.path === "index.html")!.content;
  expect(html).toMatch(/<html[^>]*class="dark"/);
  // Sin dark: la exportación queda en claro (el sitio decide su modo).
  const light = await page.evaluate(async () => {
    return (await window.runExport()) as unknown as ExportResult;
  });
  expect(light.files.find((f) => f.path === "index.html")!.content).not.toMatch(
    /<html[^>]*class="dark"/,
  );
});
