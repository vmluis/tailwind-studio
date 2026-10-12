import { test, expect } from "@playwright/test";

/**
 * Canvas element drag (design mode): dragging an element on the preview
 * reorders siblings and re-parents into containers. The bridge forwards
 * drop targets and the release because the iframe swallows pointer events.
 */
test("canvas element drag reorders and re-parents", async ({ page }) => {
  page.on('console', (m) => { if (m.text().includes('[CDND]')) console.log('IFRAME:', m.text().slice(0, 100)); });
  await page.goto("/");
  await page.waitForSelector(".tw-app");
  await page.locator(".tw-welcome-card input.tw-input").fill("Canvas DnD");
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page.locator(".tw-canvas")).toBeVisible();
  await page.getByRole("button", { name: /Hero/ }).first().click();
  await page.waitForFunction(
    () => {
      const f = document.querySelector("iframe.tw-canvas-frame");
      return !!f && (f.getAttribute("srcdoc") ?? "").includes("Build websites visually");
    },
    undefined,
    { timeout: 10000 },
  );
  await page.waitForTimeout(800);

  const frame = page.frameLocator("iframe.tw-canvas-frame");
  const h1 = frame.locator("h1").first();
  const p = frame.locator("p").first();
  const h1Box = (await h1.boundingBox())!;
  const pBox = (await p.boundingBox())!;

  // Drag the h1 onto the bottom of the paragraph (reorder after it).
  await page.mouse.move(h1Box.x + h1Box.width / 2, h1Box.y + h1Box.height / 2);
  await page.mouse.down();
  await page.mouse.move(pBox.x + pBox.width / 2, pBox.y + pBox.height - 2, { steps: 15 });
  await page.mouse.move(pBox.x + pBox.width / 2, pBox.y + pBox.height - 2);
  await page.waitForTimeout(300);
  expect(await page.locator(".tw-drag-ghost").count()).toBe(1);
  expect(await page.locator(".tw-drop-line").count()).toBe(1);
  await page.mouse.up();
  await page.waitForTimeout(1500);

  const order = await page.evaluate(() => {
    const f = document.querySelector("iframe.tw-canvas-frame");
    const src = f?.getAttribute("srcdoc") ?? "";
    const h1Idx = src.indexOf("<h1");
    const pIdx = src.indexOf("<p");
    return { h1Idx, pIdx };
  });
  expect(order.h1Idx).toBeGreaterThan(order.pIdx);

  // Drag the paragraph INTO the hero's inner div (re-parent inside).
  const pBox2 = (await p.boundingBox())!;
  const span = frame.locator("span").first();
  const spanBox = (await span.boundingBox())!;
  await page.mouse.move(pBox2.x + pBox2.width / 2, pBox2.y + pBox2.height / 2);
  await page.mouse.down();
  await page.mouse.move(spanBox.x + spanBox.width / 2, spanBox.y + spanBox.height / 2, { steps: 15 });
  await page.mouse.move(spanBox.x + spanBox.width / 2, spanBox.y + spanBox.height / 2);
  await page.waitForTimeout(300);
  expect(await page.locator(".tw-drop-line").count()).toBe(1);
  await page.mouse.up();
  await page.waitForTimeout(1500);
  const nested = await page.evaluate(() => {
    const f = document.querySelector("iframe.tw-canvas-frame");
    const src = f?.getAttribute("srcdoc") ?? "";
    return src.indexOf("<p") > src.indexOf("<span");
  });
  expect(nested).toBe(true);
});

test("selection drag tag reorders the element", async ({ page }) => {
  await page.goto("/");
  await page.waitForSelector(".tw-app");
  await page.locator(".tw-welcome-card input.tw-input").fill("Tag Drag");
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page.locator(".tw-canvas")).toBeVisible();
  await page.getByRole("button", { name: /Hero/ }).first().click();
  await page.waitForTimeout(1000);

  // Select the h1.
  await page.frameLocator("iframe.tw-canvas-frame").locator("h1").first().click({ force: true });
  await page.waitForTimeout(600);

  // The drag tag appears above the selection.
  const tag = page.locator(".tw-sel-drag-tag");
  await expect(tag).toBeVisible();
  const tagBox = (await tag.boundingBox())!;
  const pBox = (await page.frameLocator("iframe.tw-canvas-frame").locator("p").first().boundingBox())!;

  // Drag the tag onto the paragraph's bottom edge (reorder after it).
  await page.mouse.move(tagBox.x + tagBox.width / 2, tagBox.y + tagBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(pBox.x + pBox.width / 2, pBox.y + pBox.height - 2, { steps: 15 });
  await page.mouse.move(pBox.x + pBox.width / 2, pBox.y + pBox.height - 2);
  await page.waitForTimeout(300);
  await expect(page.locator(".tw-drop-line")).toBeVisible();
  await page.mouse.up();
  await page.waitForTimeout(1500);

  const moved = await page.evaluate(() => {
    const src = document.querySelector("iframe.tw-canvas-frame")?.getAttribute("srcdoc") ?? "";
    return src.indexOf("<h1") > src.indexOf("<p");
  });
  expect(moved).toBe(true);
});
