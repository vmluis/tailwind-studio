import { test, expect } from "@playwright/test";

/** Reproduces the reported crash: Inspector (Attributes tab) with a link selected. */
/**
 * Regression: the Attributes tab used to build an array INSIDE a Zustand
 * selector, which broke useSyncExternalStore snapshot caching and crashed
 * the Inspector with React error #185 (infinite update loop).
 */
test("attributes tab with a link does not crash (react #185)", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message.slice(0, 120)));
  await page.goto("/");
  await page.waitForSelector(".tw-app");
  await page.locator(".tw-welcome-card input.tw-input").fill("185 Repro");
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page.locator(".tw-canvas")).toBeVisible();
  await page.getByRole("button", { name: /Hero/ }).first().click();
  await page.waitForTimeout(1000);

  // Select a link and open the Attributes tab — the reported crash path.
  await page.frameLocator("iframe.tw-canvas-frame").locator("a").first().click({ force: true });
  await page.waitForTimeout(400);
  await page.getByRole("tab", { name: "Attributes" }).click();
  await page.waitForTimeout(800);
  await expect(page.locator(".tw-attr-row").first()).toBeVisible();

  // Switch away and back several times (the loop triggered on re-render).
  for (let i = 0; i < 3; i++) {
    await page.getByRole("tab", { name: "Design" }).click();
    await page.waitForTimeout(200);
    await page.getByRole("tab", { name: "Attributes" }).click();
    await page.waitForTimeout(300);
  }
  expect(errors.filter((e) => e.includes("185") || e.includes("Maximum update"))).toEqual([]);
  // The app is still interactive.
  await page.getByRole("tab", { name: "Tokens" }).click();
  await expect(page.locator(".tw-inspector").first()).toBeVisible();
});
