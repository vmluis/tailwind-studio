import { test, expect } from "@playwright/test";

/**
 * Editor dedicado de componentes: abre una pantalla completa con solo la
 * definición, permite cerrar sin guardar o guardar, y seguir trabajando.
 */

async function createProjectWithCardComponent(page: import("@playwright/test").Page, name: string): Promise<void> {
  await page.goto("/");
  await page.waitForSelector(".tw-app");
  await page.locator(".tw-welcome-card input.tw-input").fill(name);
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page.locator(".tw-canvas")).toBeVisible();
  await page.getByRole("button", { name: "Card", exact: true }).first().click();
  await page.waitForTimeout(900);

  // Convertir la card seleccionada en componente (botón de la fila del outline).
  await page.getByRole("tab", { name: "Outline" }).click();
  await page.waitForTimeout(400);
  const row = page.locator('.tw-outline-row:has(.tw-outline-tag:text-is("div"))').first();
  await row.hover();
  await row.getByRole("button", { name: "Create component from this element" }).click();
  const promptModal = page.getByRole("dialog", { name: "New component" });
  await expect(promptModal).toBeVisible();
  await promptModal.getByRole("textbox").fill("Test Card");
  await promptModal.getByRole("button", { name: "Create" }).click();
}

test("el editor de componentes carga solo ese componente y cierra sin guardar", async ({ page }) => {
  await createProjectWithCardComponent(page, "Comp Editor");

  await page.getByRole("tab", { name: "Files" }).click();
  const compRow = page.locator(".tw-files-row", { hasText: "Test Card" }).first();
  await compRow.hover();
  await page.getByRole("button", { name: "Edit component" }).click();

  // Pantalla del editor: cabecera con el nombre y lienzo con el componente.
  await expect(page.locator(".tw-comp-edit-title")).toContainText("Test Card");
  const frame = page.locator(".tw-canvas-frame");
  await expect(frame).toBeVisible();
  const srcdoc = (await frame.getAttribute("srcdoc")) ?? "";
  expect(srcdoc).toContain("rounded-xl"); // marcado de la card de biblioteca

  // Cerrar sin guardar descarta el borrador y vuelve al shell principal.
  await page.getByRole("button", { name: "Close without saving" }).click();
  await expect(page.getByRole("tab", { name: "Outline" })).toBeVisible();
});

test("guardar desde el editor conserva la definición y permite seguir trabajando", async ({ page }) => {
  await createProjectWithCardComponent(page, "Comp Save");

  await page.getByRole("tab", { name: "Files" }).click();
  const compRow = page.locator(".tw-files-row", { hasText: "Test Card" }).first();
  await compRow.hover();
  await page.getByRole("button", { name: "Edit component" }).click();
  await expect(page.getByText("Editing component:")).toBeVisible();

  // El outline del editor muestra el árbol del componente.
  await page.getByRole("tab", { name: "Outline" }).click();
  await expect(page.locator(".tw-outline-row").first()).toBeVisible();

  // Guardar y cerrar: vuelve al proyecto con la definición intacta.
  await page.getByRole("button", { name: "Save & close" }).click();
  await expect(page.getByRole("dialog", { name: "Project settings" })).toHaveCount(0);
  await expect(page.getByRole("tab", { name: "Files" })).toBeVisible();
  await page.getByRole("tab", { name: "Files" }).click();
  await expect(page.locator(".tw-files-name", { hasText: "Test Card" }).first()).toBeVisible();
});
