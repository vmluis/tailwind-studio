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

  // Add an "ocean" color token.
  await page.getByRole("tab", { name: "Tokens" }).click();
  const colorsSection = page.locator(".tw-section", { hasText: "Colors" }).first();
  const addRow = colorsSection.locator(".tw-row").last();
  await addRow.locator("input").nth(0).fill("ocean");
  await addRow.locator("input").nth(1).fill("#0ea5e9");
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
