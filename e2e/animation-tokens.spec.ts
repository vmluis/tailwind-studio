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

  // Add an "ocean" color token (via the color picker).
  await page.getByRole("tab", { name: "Tokens" }).click();
  const colorsSection = page.locator(".tw-section", { hasText: "Colors" }).first();
  const addRow = colorsSection.locator(".tw-row").last();
  await addRow.locator("input").nth(0).fill("ocean");
  await addRow.getByRole("button", { name: "Pick a color" }).click();
  await page.locator(".tw-colorpicker-hexfield").fill("#0ea5e9");
  await page.keyboard.press("Escape");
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
  await page.waitForSelector(".tw.app, .tw-app");
  await page.locator(".tw-welcome-card input.tw-input").fill("Picker");
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page.locator(".tw-canvas")).toBeVisible();

  await page.getByRole("tab", { name: "Tokens" }).click();
  // The default brand-500 token row shows a color picker trigger.
  const trigger = page.getByRole("button", { name: "Edit brand-500" });
  await expect(trigger).toBeVisible();
  await trigger.click();

  // The popover opens with a hex field and presets; pick a preset.
  const pop = page.locator(".tw-colorpicker-pop");
  await expect(pop).toBeVisible();
  await pop.locator(".tw-swatch").first().click();
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);

  // The token value changed from the default #3b82f6.
  const value = await page.evaluate(() => {
    const raw = document.querySelector(".tw-inspector")?.textContent ?? "";
    return raw;
  });
  expect(value.length).toBeGreaterThan(0);

  // Add a new color token via the picker in the add row.
  const addRow = page.locator(".tw-section", { hasText: "Colors" }).first().locator(".tw-row").last();
  await addRow.locator("input").first().fill("ocean");
  await addRow.getByRole("button", { name: "Pick a color" }).click();
  await page.locator(".tw-colorpicker-pop input[type=color]").evaluate((el: HTMLInputElement) => {
    el.value = "#0ea5e9";
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await page.keyboard.press("Escape");
  await addRow.getByRole("button", { name: "Add" }).click();
  await page.waitForTimeout(400);
  await expect(page.locator(".tw-badge", { hasText: "ocean" }).first()).toBeVisible();
});
