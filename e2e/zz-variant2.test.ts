import { test, expect } from "@playwright/test";

test("variant selector debug 2", async ({ page }) => {
  await page.goto("/");
  await page.waitForSelector(".tw.app, .tw-app");
  await page.locator(".tw-welcome-card input.tw-input").fill("VarDebug2");
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page.locator(".tw-canvas")).toBeVisible();
  await page.getByRole("button", { name: /Hero/ }).first().click();
  await page.waitForTimeout(1000);

  await page.frameLocator("iframe.tw-canvas-frame").locator("h1").first().click({ force: true });
  await page.getByRole("tab", { name: "Design" }).click();

  const typography = page.locator(".tw-section", { hasText: "Typography" }).first();
  await typography.locator("summary").click();
  const alignRow = page.locator(".tw-spec-row", { hasText: "Text Align" }).first();

  await alignRow.locator("select").last().selectOption("center");
  await page.waitForTimeout(600);

  // Activate md chip, set right.
  const mdChip = page.locator(".tw-variants-chips").first().getByRole("button", { name: "md" });
  await mdChip.click();
  await alignRow.locator("select").last().selectOption("right");
  await page.waitForTimeout(800);

  // h1's actual class in the IR (the HTML source view).
  const html = await page.evaluate(() => document.querySelector(".cm-content")?.textContent ?? "");
  const h1Class = /<h1[^>]*class="([^"]*)"/.exec(html)?.[1];
  console.log("H1 CLASS IN IR:", h1Class);

  // Render the canvas doc in a sandbox-free iframe; read the computed
  // text-align at mobile (390px) and desktop (1280px) widths.
  const res = await page.evaluate(async (doc) => {
    const out: Record<string, string> = {};
    for (const w of [390, 1280]) {
      const f = document.createElement("iframe");
      f.srcdoc = doc.replace("<head>", `<head><style>html,body{margin:0}</style>`);
      f.style.cssText = `position:fixed;top:0;left:0;width:${w}px;height:600px;border:0;opacity:0.01;pointer-events:none;z-index:-1`;
      document.body.appendChild(f);
      const deadline = Date.now() + 6000;
      while (Date.now() < deadline) {
        const d = f.contentDocument;
        const el = d?.querySelector("h1");
        if (d && el && d.defaultView!.getComputedStyle(el).textAlign !== "start") break;
        await new Promise((r) => setTimeout(r, 200));
      }
      const d = f.contentDocument!;
      const el = d.querySelector("h1")!;
      out[String(w)] = d.defaultView!.getComputedStyle(el).textAlign;
      f.remove();
    }
    return out;
  }, srcdoc);
  console.log("COMPUTED ALIGN BY WIDTH:", JSON.stringify(res));
});
