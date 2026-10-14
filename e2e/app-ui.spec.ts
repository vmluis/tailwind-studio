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
  // ADR-010: el bridge del lienzo se carga como script EXTERNO (los inline
  // no se ejecutan en srcdoc bajo la CSP de la app); el marcador
  // `window.__twStudioCanvas` vive en el fichero, no en el documento.
  expect(frameSrc).toContain('<script src="/canvas-bridge.js"></script>');
  expect(frameSrc).toContain('<script src="/tailwind-browser.js"></script>');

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

test("M7 features render: files panel, command palette, issues dialog, preview toggle", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push(err.message));

  await page.goto("/");
  await page.waitForSelector(".tw-app");
  await page.locator(".tw-welcome-card input.tw-input").fill("M7 Site");
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page.locator(".tw-canvas")).toBeVisible();

  // --- Files panel (project browser) ---
  await page.getByRole("tab", { name: "Files" }).click();
  await expect(page.locator(".tw-files-section").first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "Pages" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Assets" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Components" })).toBeVisible();
  await expect(page.getByRole("button", { name: /No issues found|errors/ })).toBeVisible();

  // --- Command palette (Cmd+K) ---
  await page.keyboard.press("ControlOrMeta+k");
  const palette = page.locator(".tw-palette");
  await expect(palette).toBeVisible();
  await palette.locator("input").fill("hero");
  const firstItem = palette.locator(".tw-palette-item").first();
  await expect(firstItem).toContainText(/Hero/i);
  await page.keyboard.press("Enter");
  await expect(palette).toBeHidden();
  // The hero was inserted.
  await page.waitForFunction(
    () => {
      const f = document.querySelector("iframe.tw-canvas-frame");
      return !!f && (f.getAttribute("srcdoc") ?? "").includes("Build websites visually");
    },
    undefined,
    { timeout: 10_000 },
  );

  // --- Issues dialog ---
  await page.locator(".tw-files-issues").click();
  await expect(page.locator(".tw-modal[aria-label='Check for issues']")).toBeVisible();
  await page.locator(".tw-modal[aria-label='Check for issues']").getByRole("button", { name: "Close" }).last().click();

  // --- Preview mode toggle ---
  const previewBtn = page.getByRole("button", { name: /^Preview/ });
  await previewBtn.click();
  await expect(page.getByRole("button", { name: "Previewing" })).toBeVisible();
  await page.getByRole("button", { name: "Previewing" }).click();
  await expect(page.getByRole("button", { name: /^Preview/ })).toBeVisible();

  const realErrors = errors.filter(
    (e) => !e.includes("__TAURI") && !e.includes("transformCallback"),
  );
  expect(realErrors).toEqual([]);
});
