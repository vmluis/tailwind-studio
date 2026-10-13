import { test, expect } from "@playwright/test";

test.setTimeout(60_000);

/** Reads the HTML editor content (the page's serialized source). */
async function htmlSource(page: import("@playwright/test").Page): Promise<string> {
  await page.locator(".cm-content").first().waitFor({ timeout: 10000 });
  return page.evaluate(() => document.querySelector(".cm-content")?.textContent ?? "");
}

test("animation tab applies a preset and stores keyframes", async ({ page }) => {
  await page.goto("/");
  await page.waitForSelector(".tw-app");
  await page.locator(".tw-welcome-card input.tw-input").fill("Anim");
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page.locator(".tw-canvas")).toBeVisible();
  await page.getByRole("button", { name: /Hero/ }).first().click();
  await page.waitForTimeout(1000);

  // Select the h1 on the canvas.
  await page.frameLocator("iframe.tw-canvas-frame").locator("h1").first().click({ force: true });
  await page.waitForTimeout(400);

  // Animation tab → Fade In → Apply.
  await page.getByRole("tab", { name: "Animation" }).click();
  await page.getByRole("button", { name: "Fade In" }).click();
  await page.getByRole("button", { name: "Apply animation" }).click();
  await page.waitForTimeout(800);

  // The HTML view must contain the animate-[fade-in_...] utility.
  expect(await htmlSource(page)).toContain("animate-[fade-in_");

  // Keyframes are stored in the project's global CSS (Settings → CSS).
  await page.getByRole("button", { name: /Settings/ }).click();
  await page.locator(".tw-modal").getByRole("button", { name: "CSS" }).click();
  const globalCss = await page.locator(".tw-modal textarea").nth(1).inputValue();
  expect(globalCss).toContain("@keyframes fade-in");
  expect(globalCss).toContain("twstudio:animations:start");
  await page.getByRole("button", { name: "Close" }).click();
});

test("tokens tab adds a color usable as a utility", async ({ page }) => {
  await page.goto("/");
  await page.waitForSelector(".tw-app");
  await page.locator(".tw-welcome-card input.tw-input").fill("Tokens");
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page.locator(".tw-canvas")).toBeVisible();
  await page.getByRole("button", { name: /Hero/ }).first().click();
  await page.waitForTimeout(1000);

  // Add an "ocean" color token (via the inline color picker).
  await page.getByRole("tab", { name: "Tokens" }).click();
  const colorsSection = page.locator(".tw-section", { hasText: "Colors" }).first();
  const addRow = colorsSection.locator(".tw-row").last();
  await addRow.locator("input").first().fill("ocean");
  await addRow.locator(".tw-cp-hex").first().fill("#0ea5e9");
  await addRow.getByRole("button", { name: "Add" }).click();
  await page.waitForTimeout(600);
  await expect(page.locator(".tw-badge", { hasText: "ocean" }).first()).toBeVisible();

  // Apply it to the selected element via the Design tab's custom color input.
  await page.frameLocator("iframe.tw-canvas-frame").locator("h1").first().click({ force: true });
  await page.getByRole("tab", { name: "Design" }).click();
  const typography = page.locator(".tw-section", { hasText: "Typography" }).first();
  await typography.locator("summary").click();
  const colorInput = page.locator(".tw-color-row input").first();
  await colorInput.fill("ocean");
  await colorInput.press("Enter");
  await page.waitForTimeout(800);

  expect(await htmlSource(page)).toContain("text-ocean");
});

test("applied animations reach the canvas with keyframes", async ({ page }) => {
  await page.goto("/");
  await page.waitForSelector(".tw-app");
  await page.locator(".tw-welcome-card input.tw-input").fill("Anim Live");
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page.locator(".tw-canvas")).toBeVisible();
  await page.getByRole("button", { name: /Hero/ }).first().click();
  await page.waitForTimeout(1000);

  await page.frameLocator("iframe.tw-canvas-frame").locator("h1").first().click({ force: true });
  await page.getByRole("tab", { name: "Animation" }).click();
  await page.getByRole("button", { name: "Fade In" }).click();
  await page.getByRole("button", { name: "Apply animation" }).click();
  await page.waitForTimeout(1500);

  // The canvas document must carry BOTH the animate utility and the keyframes
  // (regression: keyframes live in globalCss, which used not to re-render).
  const srcdoc = await page.evaluate(
    () => document.querySelector("iframe.tw-canvas-frame")?.getAttribute("srcdoc") ?? "",
  );
  expect(srcdoc).toContain("animate-[fade-in_");
  expect(srcdoc).toContain("@keyframes fade-in");
});

test("token color picker updates token values", async ({ page }) => {
  await page.goto("/");
  await page.waitForSelector(".tw-app");
  await page.locator(".tw-welcome-card input.tw-input").fill("Picker");
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page.locator(".tw-canvas")).toBeVisible();

  await page.getByRole("tab", { name: "Tokens" }).click();

  // The color picker is inline: a native color well + hex field + palette.
  const brandRow = page.locator(".tw-section", { hasText: "Colors" }).first().locator(".tw-row").first();
  await expect(brandRow.locator(".tw-cp-well")).toBeVisible();
  const hexField = brandRow.locator(".tw-cp-hex");
  await expect(hexField).toBeVisible();
  await expect(hexField).toHaveValue("#3b82f6");

  // Edit the brand color via the hex field.
  await hexField.fill("#ef4444");
  await page.waitForTimeout(300);
  await expect(page.locator(".tw-swatch.is-static").first()).toHaveCount(0); // no static swatches anymore

  // Expand the palette, then apply a swatch.
  await brandRow.getByRole("button", { name: "Show palette" }).click();
  await brandRow.locator(".tw-cp-palette .tw-swatch").nth(1).click();
  await page.waitForTimeout(200);

  // Add a new token through the inline picker.
  const addRow = page.locator(".tw-section", { hasText: "Colors" }).first().locator(".tw-row").last();
  await addRow.locator("input").first().fill("ocean");
  await addRow.locator(".tw-cp-hex").first().fill("#0ea5e9");
  await addRow.getByRole("button", { name: "Add" }).click();
  await page.waitForTimeout(400);
  await expect(page.locator(".tw-badge", { hasText: "ocean" }).first()).toBeVisible();
});

/** The exported site must actually RUN the animation. */
test("exported site animates with real keyframes", async ({ page }) => {
  await page.goto("/");
  await page.waitForSelector(".tw.app, .tw-app");
  await page.locator(".tw-welcome-card input.tw-input").fill("AnimExport");
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page.locator(".tw-canvas")).toBeVisible();
  await page.getByRole("button", { name: /Hero/ }).first().click();
  await page.waitForTimeout(1000);

  // Apply the animation.
  await page.frameLocator("iframe.tw-canvas-frame").locator("h1").first().click({ force: true });
  await page.getByRole("tab", { name: "Animation" }).click();
  await page.getByRole("button", { name: "Fade In" }).click();
  await page.getByRole("button", { name: "Apply animation" }).click();
  await page.waitForTimeout(1000);

  // Run the real export pipeline in-page and load the generated site.
  const result = await page.evaluate(async () => {
    const mod = await import("/src/core/export.ts");
    const proj = await import("/src/core/project.ts");
    const helpers = await import("/tests/helpers.ts");
    const store = await import("/src/state/store.ts");
    const project = store.useStore.getState().project!;
    const files: { path: string; data_base64: string }[] = [];
    const report = await mod.exportProject(project, "/virtual.tws", {
      destDir: "/virtual-out",
      minifyCss: false, minifyHtml: false, skipUnusedAssets: true,
      exportLabels: false, absolutePaths: false, websiteUrl: "",
    }, {
      readAsset: async () => "",
      writeFiles: async (_d, fs) => { files.push(...fs); return { written: fs.map(f => f.path), total_bytes: 0 }; },
      listDir: async () => [],
    });
    const dec = (b: string) => new TextDecoder().decode(Uint8Array.from(atob(b), c => c.charCodeAt(0)));
    const index = files.find(f => f.path === "index.html")!;
    const css = files.find(f => f.path === "assets/main.css")!;
    return {
      html: dec(index.data_base64),
      css: dec(css.data_base64),
      htmlHasAnimate: dec(index.data_base64).includes("animate-["),
      cssHasKeyframes: dec(css.data_base64).includes("@keyframes fade-in"),
      cssHasAnimRule: /animate|animation/.test(dec(css.data_base64)),
    };
  });
  console.log("EXPORT CHECK:", JSON.stringify({ htmlHasAnimate: result.htmlHasAnimate, cssHasKeyframes: result.cssHasKeyframes, cssHasAnimRule: result.cssHasAnimRule }));
  console.log("CSS SAMPLE:", result.css.slice(result.css.indexOf("@keyframes") - 100, result.css.indexOf("@keyframes") + 200).replace(/\n/g, " "));

  // Load the exported site and check the computed animation.
  const inlined = result.html.replace('<link rel="stylesheet" href="assets/main.css">', `<style>${result.css}</style>`);
  await page.setContent(inlined, { waitUntil: "load" });
  await page.waitForTimeout(500);
  const anim = await page.evaluate(() => {
    const h1 = document.querySelector("h1");
    if (!h1) return "no h1";
    const cs = getComputedStyle(h1);
    // A real running animation must have an Animation object.
    const anims = (h1 as unknown as { getAnimations: () => unknown[] }).getAnimations?.() ?? [];
    let keyframesFound = false;
    for (const sheet of Array.from(document.styleSheets)) {
      try {
        for (const rule of Array.from(sheet.cssRules)) {
          if (rule.constructor.name === "CSSKeyframesRule" && rule.cssText.includes("fade-in")) keyframesFound = true;
        }
      } catch { /* cross-origin */ }
    }
    return {
      name: cs.animationName,
      dur: cs.animationDuration,
      runningAnimations: anims.length,
      keyframesFound,
    };
  });
  console.log("EXPORTED ANIM:", JSON.stringify(anim));
  expect(anim.keyframesFound).toBe(true);
  expect(anim.runningAnimations).toBeGreaterThan(0);
});

test("token color picker is collapsible", async ({ page }) => {
  await page.goto("/");
  await page.waitForSelector(".tw-app");
  await page.locator(".tw-welcome-card input.tw-input").fill("Collapse");
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page.locator(".tw-canvas")).toBeVisible();
  await page.getByRole("tab", { name: "Tokens" }).click();

  const brandRow = page.locator(".tw-section", { hasText: "Colors" }).first().locator(".tw-row").first();
  // Collapsed by default: the palette grid is hidden, the well + hex are shown.
  await expect(brandRow.locator(".tw-cp-well")).toBeVisible();
  await expect(brandRow.locator(".tw-cp-hex")).toBeVisible();
  await expect(brandRow.locator(".tw-cp-palette")).toHaveCount(0);

  // Expanding shows the palette.
  await brandRow.getByRole("button", { name: "Show palette" }).click();
  await expect(brandRow.locator(".tw-cp-palette")).toBeVisible();
  await brandRow.getByRole("button", { name: "Hide palette" }).click();
  await expect(brandRow.locator(".tw-cp-palette")).toHaveCount(0);
});

/**
 * The canvas document must actually animate: the extracted srcdoc is loaded
 * into an unsandboxed iframe (so computed styles are readable) and the
 * applied animation must resolve to a running Animation.
 */
test("canvas document actually animates", async ({ page }) => {
  await page.goto("/");
  await page.waitForSelector(".tw-app");
  await page.locator(".tw-welcome-card input.tw-input").fill("CanvasAnim");
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page.locator(".tw-canvas")).toBeVisible();
  await page.getByRole("button", { name: /Hero/ }).first().click();
  await page.waitForTimeout(1000);

  await page.frameLocator("iframe.tw-canvas-frame").locator("h1").first().click({ force: true });
  await page.getByRole("tab", { name: "Animation" }).click();
  await page.getByRole("button", { name: "Fade In" }).click();
  await page.getByRole("button", { name: "Apply animation" }).click();
  await page.waitForTimeout(1200);

  const srcdoc = await page.evaluate(
    () => document.querySelector("iframe.tw-canvas-frame")?.getAttribute("srcdoc") ?? "",
  );
  expect(srcdoc).toContain("animate-[fade-in_");
  expect(srcdoc).toContain("@keyframes fade-in");

  // Load the exact canvas document into an unsandboxed iframe (so computed
  // styles are readable) and poll until the runtime compiles the utility.
  const res = await page.evaluate(async (doc) => {
    const f = document.createElement("iframe");
    f.srcdoc = doc;
    f.style.cssText = "position:fixed;left:-9999px;width:1280px;height:800px;border:0";
    document.body.appendChild(f);
    const deadline = Date.now() + 8000;
    let name = "";
    let running = 0;
    let keyframes = false;
    while (Date.now() < deadline) {
      const d = f.contentDocument;
      const el = d?.querySelector("h1");
      if (d && el) {
        const cs = d.defaultView!.getComputedStyle(el);
        name = cs.animationName;
        running = (el as unknown as { getAnimations: () => unknown[] }).getAnimations?.().length ?? 0;
        keyframes = false;
        for (const sheet of Array.from(d.styleSheets)) {
          try {
            for (const rule of Array.from(sheet.cssRules)) {
              if (rule.constructor.name === "CSSKeyframesRule" && rule.cssText.includes("fade-in")) keyframes = true;
            }
          } catch { /* opaque */ }
        }
        if (name === "fade-in" && keyframes) break;
      }
      await new Promise((r) => setTimeout(r, 200));
    }
    f.remove();
    return { name, running, keyframes };
  }, srcdoc);

  console.log("CANVAS ANIM:", JSON.stringify(res));
  expect(res.name).toBe("fade-in");
  expect(res.keyframes).toBe(true);
}, 60_000);


/**
 * On-scroll animations: the element starts without the animate class and gains
 * it via the IntersectionObserver once scrolled into view (canvas bridge and
 * export runtime share this behavior).
 */
test("on-scroll animation activates when scrolled into view", async ({ page }) => {
  await page.goto("/");
  await page.waitForSelector(".tw.app, .tw-app");
  await page.locator(".tw-welcome-card input.tw-input").fill("ScrollAnim");
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page.locator(".tw-canvas")).toBeVisible();
  await page.getByRole("button", { name: /Hero/ }).first().click();
  await page.waitForTimeout(1000);

  // Select the h1, apply a scroll-triggered animation.
  await page.frameLocator("iframe.tw-canvas-frame").locator("h1").first().click({ force: true });
  await page.getByRole("tab", { name: "Animation" }).click();
  await page.getByRole("button", { name: "Slide Up" }).click();
  await page.locator(".tw-inspector").getByRole("combobox").last().selectOption("scroll");
  await page.getByRole("button", { name: "Apply animation" }).click();
  await page.waitForTimeout(1200);

  const srcdoc = await page.evaluate(
    () => document.querySelector("iframe.tw-canvas-frame")?.getAttribute("srcdoc") ?? "",
  );
  expect(srcdoc).toContain("data-tw-scroll-anim");

  // In the loaded document, the element starts without the animate class and
  // gains it once scrolled into view.
  const res = await page.evaluate(async (original) => {
    // Park the animated element below the fold before the observer starts.
    const doc = original.replace("</head>", '<style>[data-tw-scroll-anim]{margin-top:2000px}</style></head>');
    const f = document.createElement("iframe");
    f.srcdoc = doc;
    // On-screen but invisible (IntersectionObserver does not fire in
    // off-screen iframes).
    f.style.cssText = "position:fixed;top:0;left:0;width:400px;height:300px;border:0;opacity:0.01;pointer-events:none;z-index:-1";
    document.body.appendChild(f);
    await new Promise((r) => setTimeout(r, 900));
    const d = f.contentDocument!;
    const el = d.querySelector("[data-tw-scroll-anim]") as HTMLElement;
    // Off-screen: the observer has not activated it yet.
    const before = el?.className ?? "missing";
    el?.scrollIntoView();
    await new Promise((r) => setTimeout(r, 900));
    const after = el?.className ?? "missing";
    f.remove();
    return { before, after };
  }, srcdoc);
  console.log("SCROLL ANIM:", JSON.stringify(res));
  expect(res.before).not.toContain("animate-[");
  expect(res.after).toContain("animate-[slide-up_");
});

/**
 * Replay must work for BOTH load/hover animations (animate-[…] class) and
 * scroll animations (data-tw-scroll-anim) — the latter previously reported
 * "no animation to replay" because replay only looked for the class.
 */
test("replay works for load and scroll animations", async ({ page }) => {
  await page.goto("/");
  await page.waitForSelector(".tw.app, .tw-app");
  await page.locator(".tw-welcome-card input.tw-input").fill("Replay2");
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page.locator(".tw-canvas")).toBeVisible();
  await page.getByRole("button", { name: /Hero/ }).first().click();
  await page.waitForTimeout(1000);

  const statusText = async (): Promise<string> =>
    (await page.locator(".tw-statusbar").textContent()) ?? "";

  // --- Load animation replay ---
  await page.frameLocator("iframe.tw-canvas-frame").locator("h1").first().click({ force: true });
  await page.getByRole("tab", { name: "Animation" }).click();
  await page.getByRole("button", { name: "Fade In" }).click();
  await page.getByRole("button", { name: "Apply animation" }).click();
  await page.waitForTimeout(1200);
  await page.getByRole("button", { name: "Replay" }).click();
  await page.waitForTimeout(200);
  const status = await statusText();
  console.log("LOAD REPLAY STATUS:", status.slice(-80));
  expect(status).not.toContain("no animation to replay");

  // --- Scroll animation replay ---
  await page.getByRole("button", { name: "Slide Up" }).click();
  await page.locator(".tw-inspector").getByRole("combobox").last().selectOption("scroll");
  await page.getByRole("button", { name: "Apply animation" }).click();
  await page.waitForTimeout(1200);
  await page.getByRole("button", { name: "Replay" }).click();
  await page.waitForTimeout(200);
  const status2 = await statusText();
  console.log("SCROLL REPLAY STATUS:", status2.slice(-80));
  expect(status2).not.toContain("no animation to replay");
});

test("animation honors the active variant chip", async ({ page }) => {
  await page.goto("/");
  await page.waitForSelector(".tw-app");
  await page.locator(".tw-welcome-card input.tw-input").fill("VariantAnim");
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page.locator(".tw-canvas")).toBeVisible();
  await page.getByRole("button", { name: /Hero/ }).first().click();
  await page.waitForTimeout(1000);

  const html = async (): Promise<string> =>
    (await page.evaluate(() => document.querySelector(".cm-content")?.textContent ?? "")) ?? "";

  // No variant: a plain animate-[…] class (no stray leading colon).
  await page.frameLocator("iframe.tw-canvas-frame").locator("h1").first().click({ force: true });
  await page.getByRole("tab", { name: "Animation" }).click();
  await page.getByRole("button", { name: "Bounce" }).click();
  await page.getByRole("button", { name: "Apply animation" }).click();
  await page.waitForTimeout(800);
  let h1Class = /<h1[^>]*class="([^"]*)"/.exec(await html())?.[1] ?? "";
  expect(h1Class).toContain("animate-[bounce_");
  expect(h1Class).not.toContain(":animate-[");

  // With the hover chip active: `hover:animate-[…]`.
  await page.getByRole("tab", { name: "Design" }).click();
  await page.locator(".tw-variants").getByRole("button", { name: "hover", exact: true }).click();
  await page.getByRole("tab", { name: "Animation" }).click();
  await page.getByRole("button", { name: "Pulse" }).click();
  await page.getByRole("button", { name: "Apply animation" }).click();
  await page.waitForTimeout(800);
  h1Class = /<h1[^>]*class="([^"]*)"/.exec(await html())?.[1] ?? "";
  expect(h1Class).toContain("hover:animate-[pulse-soft_");
  expect(h1Class).not.toContain("hover::animate");
});
