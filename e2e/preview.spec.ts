import { test, expect } from "@playwright/test";

test("preview mode toggles, gates selection, and stays live", async ({ page }) => {

  await page.goto("/");
  await page.waitForSelector(".tw-app");
  await page.locator(".tw-welcome-card input.tw-input").fill("Preview Test");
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

  // Baseline: click in canvas selects
  const frame = page.frameLocator("iframe.tw-canvas-frame");
  await frame.locator("h1").first().click({ force: true });
  await page.waitForTimeout(400);
  const chip = async (): Promise<string> =>
    (await page.locator(".tw-chip-tw").first().textContent().catch(() => "NONE")) ?? "NONE";
  expect(await chip()).toBe("h1");

  // Enter preview
  const previewBtn = page.getByRole("button", { name: /^Preview/ });
  await previewBtn.click();
  await page.waitForTimeout(800);
  await expect(page.getByRole("button", { name: "Previewing" })).toBeVisible();

  // Click a DIFFERENT element in the canvas while in preview → selection must NOT change
  const frame2 = page.frameLocator("iframe.tw-canvas-frame");
  await page.waitForTimeout(500);
  await frame2.locator("p").first().click({ force: true });
  await page.waitForTimeout(500);
  // Selection is gated in preview mode.
  expect(await chip()).toBe("h1");
  expect(await page.locator(".tw-canvas-outline-selected").count()).toBe(0);

  // Real-time reload: change text via the inspector while in preview
  const textArea = page.locator(".tw-section textarea").first();
  await textArea.fill("PREVIEW UPDATED TEXT");
  await textArea.blur();
  await page.waitForTimeout(1200);
  // The rendered DOM inside the iframe updates live (patched without reload).
  await expect(page.frameLocator("iframe.tw-canvas-frame").locator("h1").first()).toHaveText(
    "PREVIEW UPDATED TEXT",
  );

});
