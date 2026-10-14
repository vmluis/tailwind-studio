import { test, expect } from "@playwright/test";

/** El toggle de apariencia debe cambiar la app Y el preview del lienzo. */
test("el toggle de modo claro/oscuro cambia la app y el lienzo", async ({ page }) => {
  await page.goto("/");
  await page.waitForSelector(".tw-app");
  await page.locator(".tw-welcome-card input.tw-input").fill("DarkMode");
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page.locator(".tw-canvas")).toBeVisible();
  await page.waitForTimeout(1200);

  const appBefore = await page.evaluate(() => document.documentElement.className);
  const frame = page.frames().find((f) => f !== page.mainFrame());
  const canvasBefore = frame ? await frame.evaluate(() => document.documentElement.className) : "";
  expect(appBefore).toBe("dark"); // la app arranca en oscuro

  await page.getByTitle(/light mode|dark mode/i).click();
  await page.waitForTimeout(800);
  const appAfter = await page.evaluate(() => document.documentElement.className);
  expect(appAfter).toBe(""); // la app cambia a claro
  const frameAfter = page.frames().find((f) => f !== page.mainFrame());
  const canvasAfter = frameAfter ? await frameAfter.evaluate(() => document.documentElement.className) : "";
  expect(canvasAfter).toBe(""); // y el lienzo también

  // Volver a oscuro.
  await page.getByTitle(/light mode|dark mode/i).click();
  await page.waitForTimeout(800);
  expect(await page.evaluate(() => document.documentElement.className)).toBe("dark");
});

/** Importar HTML sin proyecto previo: debe crear el proyecto a partir del sitio. */
test("importar HTML desde la bienvenida crea el proyecto", async ({ page }) => {
  await page.goto("/");
  await page.waitForSelector(".tw-app");
  await page.getByRole("button", { name: "Import HTML site…" }).click();
  const dialog = page.getByRole("dialog", { name: "Import an existing site" });
  await expect(dialog).toBeVisible();

  // Modo «pegar» (no requiere diálogo nativo).
  await dialog.getByRole("button", { name: /paste/i }).click();
  await dialog
    .locator("textarea")
    .fill('<!doctype html><html><head><title>Mi sitio importado</title></head><body><h1 class="text-3xl">Hola importado</h1></body></html>');
  await dialog.getByRole("button", { name: /^Import/i }).last().click();

  // Se crea el proyecto y la página importada se ve en el lienzo.
  await expect(page.locator(".tw-canvas-frame")).toBeVisible({ timeout: 10_000 });
  const frame = page.frames().find((f) => f !== page.mainFrame());
  expect(frame).toBeTruthy();
  const html = await frame!.evaluate(() => document.body.innerHTML);
  expect(html).toContain("Hola importado");
  // El estado lo confirma.
  await expect(page.getByRole("status")).toContainText("Imported 1 page");
});
