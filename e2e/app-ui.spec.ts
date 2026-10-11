/**
 * UI smoke test — loads the real application frontend in a browser and
 * verifies the shell, welcome screen and a core editing flow render without
 * runtime errors. (Tauri IPC is unavailable in the browser, so filesystem
 * actions are not exercised here — see docs/testing/test-results.md.)
 */

import { test, expect } from "@playwright/test";

test("app shell renders and the welcome screen works", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push(err.message));

  await page.goto("/");
  await page.waitForSelector(".tw-app", { timeout: 15_000 });

  // Title bar + welcome screen (the toolbar lives under the welcome overlay
  // until a project is open, which is the intended first-run experience).
  await expect(page.locator(".tw-titlebar-name")).toHaveText("Tailwind Studio");
  await expect(page.locator(".tw-welcome-title")).toHaveText("Tailwind Studio");

  // Create a project from the welcome screen
  const nameInput = page.locator(".tw-welcome-card input.tw-input");
  await nameInput.fill("Playwright Site");
  await page.getByRole("button", { name: "Create project" }).click();

  // The workspace appears with panels and an empty canvas
  await expect(page.locator(".tw-panel-host-left")).toBeVisible();
  await expect(page.locator(".tw-toolbar").getByRole("button", { name: /New/ })).toBeVisible();
  await expect(page.locator(".tw-canvas")).toBeVisible();
  await expect(page.locator(".tw-titlebar-name")).toHaveText("Playwright Site");

  // The canvas iframe renders the generated document with the Tailwind runtime
  const frame = page.locator("iframe.tw-canvas-frame");
  await expect(frame).toBeVisible();
  const frameSrc = await frame.getAttribute("srcdoc");
  expect(frameSrc).toContain("text/tailwindcss");
  expect(frameSrc).toContain("@import \"tailwindcss\"");
  expect(frameSrc).toContain("__twStudioCanvas");

  // Insert a component from the library into the page
  await page.getByRole("button", { name: /Hero/ }).first().click();
  await expect(page.locator(".tw-canvas-frame")).toBeVisible();

  // Inspector shows the selected element's tag
  await expect(page.locator(".tw-chip-tw").first()).toBeVisible();

  // The canvas re-renders with the hero content (wait for new srcdoc)
  await page.waitForFunction(
    () => {
      const f = document.querySelector("iframe.tw-canvas-frame");
      return !!f && (f.getAttribute("srcdoc") ?? "").includes("Build websites visually");
    },
    undefined,
    { timeout: 10_000 },
  );

  // Tauri IPC (event listeners, filesystem commands) is unavailable in a
  // plain browser, so those runtime errors are expected in this smoke test.
  const realErrors = errors.filter(
    (e) => !e.includes("__TAURI") && !e.includes("transformCallback"),
  );
  expect(realErrors).toEqual([]);
});
