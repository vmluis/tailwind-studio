import { test, expect } from "@playwright/test";

/**
 * Spacing drag handles (padding/margin by dragging selection edges),
 * the Pad/Mar mode toggle and the box-model overlay (hover).
 */
test("spacing drag handle + box model overlay", async ({ page }) => {
  await page.goto("/");
  await page.waitForSelector(".tw-app");
  await page.locator(".tw-welcome-card input.tw-input").fill("Spacing");
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page.locator(".tw-canvas")).toBeVisible();
  await page.getByRole("button", { name: /Hero/ }).first().click();
  await page.waitForTimeout(1000);

  // Select the hero's heading.
  await page.frameLocator("iframe.tw-canvas-frame").locator("h1").first().click({ force: true });
  await page.waitForTimeout(500);

  console.log("CHIP:", await page.locator(".tw-chip-tw").first().textContent().catch(() => "NONE"));
  console.log("HANDLE COUNT:", await page.locator(".tw-spacing-handle-b").count());
  console.log("TAG COUNT:", await page.locator(".tw-sel-drag-tag").count());
  // The spacing handles are visible.
  const handle = page.locator(".tw-spacing-handle-b").first();
  await expect(handle).toBeVisible();
  const hBox = (await handle.boundingBox())!;
  // Drag the bottom handle downward (~80px → 20 units).
  await page.mouse.move(hBox.x + hBox.width / 2, hBox.y + hBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(hBox.x + hBox.width / 2, hBox.y + hBox.height / 2 + 80, { steps: 10 });
  await page.mouse.move(hBox.x + hBox.width / 2, hBox.y + hBox.height / 2 + 80);
  await page.mouse.up();
  await page.waitForTimeout(800);

  const html = await page.evaluate(() => document.querySelector(".cm-content")?.textContent ?? "");
  console.log("HAS PB:", /class=\"[^\"]*pb-2[0-9]/.test(html));

  // Box model overlay: enable + hover the heading.
  await page.getByRole("button", { name: "Box model" }).click();
  const frame = page.frameLocator("iframe.tw-canvas-frame");
  await frame.locator("p").first().hover({ force: true });
  await page.waitForTimeout(200);
  await frame.locator("h1").first().hover({ force: true });
  await page.waitForTimeout(500);
  console.log("BOX MODEL VISIBLE:", await page.locator(".tw-boxmodel-margin").count());
});
