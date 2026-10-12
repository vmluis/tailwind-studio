import { test, expect } from "@playwright/test";

/**
 * Drag & drop: library → canvas must insert the component, including on an
 * EMPTY page (the body is the drop target). Regression: without pointer
 * capture the canvas iframe swallows the pointerup and drops never complete.
 */
test("library to canvas drag inserts the component", async ({ page }) => {
  await page.goto("/");
  await page.waitForSelector(".tw-app");
  await page.locator(".tw-welcome-card input.tw-input").fill("DnD Test");
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page.locator(".tw-canvas")).toBeVisible();
  await page.waitForTimeout(600);

  const initialChildren = await page.evaluate(() => {
    const f = document.querySelector("iframe.tw-canvas-frame");
    return (f?.getAttribute("srcdoc") ?? "").length;
  });

  // Drag the Hero card onto the canvas center.
  const card = page.getByRole("button", { name: /Hero/ }).first();
  await card.scrollIntoViewIfNeeded();
  await page.waitForTimeout(200);
  const cardBox = (await card.boundingBox())!;
  const canvas = (await page.locator(".tw-canvas-stage").boundingBox())!;
  await page.mouse.move(cardBox.x + cardBox.width / 2, cardBox.y + cardBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(cardBox.x + cardBox.width / 2 + 30, cardBox.y + cardBox.height / 2 + 10, { steps: 5 });
  await page.mouse.move(canvas.x + canvas.width / 2, canvas.y + canvas.height / 3, { steps: 10 });
  await page.waitForTimeout(300);
  expect(await page.locator(".tw-drag-ghost").count()).toBe(1);
  expect(await page.locator(".tw-drop-line").count()).toBe(1);
  await page.mouse.up();
  await page.waitForTimeout(1500);
  const afterChildren = await page.evaluate(() => {
    const f = document.querySelector("iframe.tw-canvas-frame");
    return (f?.getAttribute("srcdoc") ?? "").length;
  });
  expect(afterChildren).toBeGreaterThan(initialChildren);
  const hasHero = await page.evaluate(() => {
    const f = document.querySelector("iframe.tw-canvas-frame");
    return (f?.getAttribute("srcdoc") ?? "").includes("Build websites visually");
  });
  expect(hasHero).toBe(true);
});
