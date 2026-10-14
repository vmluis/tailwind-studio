import { test, expect, type Page } from "@playwright/test";

/**
 * Regresión: en los diálogos con inputs vinculados al store (Project
 * settings), cada tecla provocaba un render que re-enfocaba el contenedor del
 * modal, robando el foco del input tras una sola letra. Estos tests teclean
 * carácter a carácter y comprueban que el foco nunca se pierde.
 */

async function createProjectAndOpenSettings(page: Page): Promise<void> {
  await page.goto("/");
  await page.waitForSelector(".tw-app");
  await page.locator(".tw-welcome-card input.tw-input").fill("Focus Test");
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page.locator(".tw-canvas")).toBeVisible();

  await page.getByRole("tab", { name: "Files" }).click();
  await page.getByRole("button", { name: /Manage pages/ }).click();
  const dialog = page.getByRole("dialog", { name: "Project settings" });
  await expect(dialog).toBeVisible();
}

/** Teccla letra a letra dentro del diálogo y devuelve valor final + foco. */
async function typeKeepingFocus(
  page: Page,
  selector: string,
  text: string,
): Promise<{ value: string; focused: boolean }> {
  const scoped = `[role="dialog"] ${selector}`;
  const input = page.locator(scoped).first();
  await input.click();
  await input.press("End");
  await input.pressSequentially(text, { delay: 20 });
  return page.evaluate((sel) => {
    const el = document.querySelector(sel) as HTMLInputElement | null;
    return {
      value: el?.value ?? "",
      focused: document.activeElement === el,
    };
  }, scoped);
}

test("settings: typing in a theme color keeps focus and the full value", async ({ page }) => {
  await createProjectAndOpenSettings(page);
  const before = await page.locator('[role="dialog"] .tw-row input').first().inputValue();
  const result = await typeKeepingFocus(page, ".tw-row input", "9");
  expect(result.value).toBe(before + "9");
  expect(result.focused).toBe(true);
});

test("settings: typing in a page name keeps focus and the full value", async ({ page }) => {
  await createProjectAndOpenSettings(page);
  await page.getByRole("button", { name: "Pages", exact: true }).click();
  const before = await page.locator('[role="dialog"] .tw-row input').first().inputValue();
  const result = await typeKeepingFocus(page, ".tw-row input", "X");
  expect(result.value).toBe(before + "X");
  expect(result.focused).toBe(true);
});

test("settings: typing in a theme font keeps focus and the full value", async ({ page }) => {
  await createProjectAndOpenSettings(page);
  await page.getByRole("button", { name: "Fonts", exact: true }).click();
  // Crear un token de fuente y luego editar su valor letra a letra.
  await page.locator('[role="dialog"] .tw-row input').first().fill("display");
  await page.locator('[role="dialog"] .tw-row input').nth(1).fill("Inter, sans-serif");
  await page.getByRole("button", { name: "Add" }).first().click();
  const before = await page.locator('[role="dialog"] .tw-row input').first().inputValue();
  const result = await typeKeepingFocus(page, ".tw-row input", "!");
  expect(result.value).toBe(before + "!");
  expect(result.focused).toBe(true);
});

test("settings: multi-character typing lands completely in a color value", async ({ page }) => {
  await createProjectAndOpenSettings(page);
  const before = await page.locator('[role="dialog"] .tw-row input').first().inputValue();
  const result = await typeKeepingFocus(page, ".tw-row input", "abc");
  expect(result.value).toBe(before + "abc");
});
