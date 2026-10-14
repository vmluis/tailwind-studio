/**
 * M7 batch 2: page templates, find & replace, fonts browser, shortcuts.
 */
import { test, expect } from "@playwright/test";

test.setTimeout(60_000);

async function htmlSource(page: import("@playwright/test").Page): Promise<string> {
  await page.locator(".cm-content").first().waitFor({ timeout: 10000 });
  return page.evaluate(() => document.querySelector(".cm-content")?.textContent ?? "");
}

test("new page from template creates a full page", async ({ page }) => {
  await page.goto("/");
  await page.waitForSelector(".tw-app");
  await page.locator(".tw-welcome-card input.tw-input").fill("Templates");
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page.locator(".tw-canvas")).toBeVisible();

  await page.getByRole("tab", { name: "Files" }).click();
  await page.getByRole("button", { name: "New page from template" }).click();
  await page.getByRole("button", { name: /Pricing page/ }).click();
  await page.waitForTimeout(800);

  // The new page is active and contains pricing markup.
  expect(await htmlSource(page)).toContain("Pricing");
  await expect(page.getByRole("tab", { name: "Files" })).toBeVisible();
  const rows = page.locator(".tw-files-row");
  await expect(rows.filter({ hasText: "Pricing page" })).toHaveCount(1);
});

test("find & replace rewrites classes across the project", async ({ page }) => {
  await page.goto("/");
  await page.waitForSelector(".tw-app");
  await page.locator(".tw-welcome-card input.tw-input").fill("FR");
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page.locator(".tw-canvas")).toBeVisible();
  await page.getByRole("button", { name: /Hero/ }).first().click();
  await page.waitForTimeout(1000);
  await expect(await htmlSource(page)).toContain("text-5xl");

  // Open find & replace via ⌘F.
  await page.keyboard.press("ControlOrMeta+f");
  const frModal = page.locator(".tw-modal");
  await frModal.locator("input").nth(0).fill("text-5xl");
  await frModal.locator("input").nth(1).fill("text-7xl");
  await frModal.getByRole("button", { name: "Replace" }).click();
  // La confirmación ahora es un modal in-app (los window.confirm nativos no
  // funcionan en el webview de Tauri).
  const confirmModal = page.getByRole("dialog", { name: "Replace matches?" });
  await expect(confirmModal).toBeVisible();
  await confirmModal.getByRole("button", { name: "Replace" }).click();
  await page.waitForTimeout(600);
  expect(await htmlSource(page)).toContain("text-7xl");
  expect(await htmlSource(page)).not.toContain("text-5xl");
});

test("fonts dialog searches and adds a font", async ({ page }) => {
  await page.goto("/");
  await page.waitForSelector(".tw-app");
  await page.locator(".tw-welcome-card input.tw-input").fill("Fonts");
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page.locator(".tw-canvas")).toBeVisible();

  await page.getByRole("tab", { name: "Tokens" }).click();
  await page.getByRole("button", { name: "Browse Google Fonts…" }).click();
  const modal = page.locator(".tw-modal");
  await modal.getByPlaceholder("Search families…").fill("Inter");
  await expect(modal.getByText("Inter", { exact: true }).first()).toBeVisible();
  await modal.getByRole("button", { name: "+ token" }).first().click();
  await page.waitForTimeout(400);
  // The token now exists in the Tokens panel.
  await expect(page.locator(".tw-badge", { hasText: "font-inter" })).toBeVisible();
});

test("shortcuts dialog lists shortcuts", async ({ page }) => {
  await page.goto("/");
  await page.waitForSelector(".tw-app");
  await page.locator(".tw-welcome-card input.tw-input").fill("Keys");
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page.locator(".tw-canvas")).toBeVisible();

  await page.keyboard.press("/");
  const modal = page.locator(".tw-modal");
  await expect(modal).toBeVisible();
  await expect(modal.getByText("Find & Replace…")).toBeVisible();
  await expect(modal.getByText("Toggle preview mode")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(modal).toBeHidden();
});

test("group/peer variants: marker + variant chip", async ({ page }) => {
  await page.goto("/");
  await page.waitForSelector(".tw-app");
  await page.locator(".tw-welcome-card input.tw-input").fill("Group");
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page.locator(".tw-canvas")).toBeVisible();
  await page.getByRole("button", { name: /Hero/ }).first().click();
  await page.waitForTimeout(1000);

  // Select the outer section, mark it as a group.
  await page.frameLocator("iframe.tw-canvas-frame").locator("section").first().click({ force: true });
  await page.getByRole("tab", { name: "Design" }).click();
  await page.getByRole("button", { name: "group", exact: true }).click();
  await page.waitForTimeout(400);
  expect(await htmlSource(page)).toContain("group");

  // Select the inner button, apply a group-hover utility via the chip.
  await page.frameLocator("iframe.tw-canvas-frame").locator("a").first().click({ force: true });
  await page.getByRole("button", { name: "group-hover" }).click();
  // Expand the Typography section (sections are collapsed <details>).
  const typography = page.locator(".tw-section", { hasText: "Typography" }).first();
  await typography.locator("summary").click();
  const input = page.locator(".tw-color-row input").first();
  await input.fill("red-500");
  await input.press("Enter");
  await page.waitForTimeout(600);
  expect(await htmlSource(page)).toContain("group-hover:text-red-500");
});

test("variant chips: breakpoints switch (not stack), states combine", async ({ page }) => {
  await page.goto("/");
  await page.waitForSelector(".tw-app");
  await page.locator(".tw-welcome-card input.tw-input").fill("Variants");
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page.locator(".tw-canvas")).toBeVisible();
  await page.getByRole("button", { name: /Hero/ }).first().click();
  await page.waitForTimeout(1000);

  await page.frameLocator("iframe.tw-canvas-frame").locator("h1").first().click({ force: true });
  await page.getByRole("tab", { name: "Design" }).click();
  const spacing = page.locator(".tw-section", { hasText: "Spacing" }).first();
  await spacing.locator("summary").click();
  const padRow = page.locator(".tw-spec-row", { hasText: "Padding" }).first();

  const html = async (): Promise<string> =>
    (await page.evaluate(() => document.querySelector(".cm-content")?.textContent ?? "")) ?? "";

  // Activate sm, set 2.
  await page.locator(".tw-variants").getByRole("button", { name: "sm", exact: true }).click();
  await padRow.locator("select").last().selectOption("2");
  await page.waitForTimeout(400);

  // Activate md — it must REPLACE sm, not stack (no `sm:md:p-…`).
  await page.locator(".tw-variants").getByRole("button", { name: "md", exact: true }).click();
  await padRow.locator("select").last().selectOption("3");
  await page.waitForTimeout(400);

  let h1Class = /<h1[^>]*class="([^"]*)"/.exec(await html())?.[1] ?? "";
  expect(h1Class).toContain("md:p-3");
  // El padding cambia de breakpoint sin apilar (sm:p-2 se reemplaza). Se
  // comprueba la PROPIEDAD editada: la plantilla del héroe tiene su propio
  // `sm:text-6xl`, que es legítimo y no debe borrarse.
  expect(h1Class).not.toContain("sm:p");
  expect(h1Class).not.toContain("sm:md");

  // States combine WITH the breakpoint (md:hover:p-4).
  await page.locator(".tw-variants").getByRole("button", { name: "hover", exact: true }).click();
  await padRow.locator("select").last().selectOption("4");
  await page.waitForTimeout(400);
  h1Class = /<h1[^>]*class="([^"]*)"/.exec(await html())?.[1] ?? "";
  expect(h1Class).toContain("md:hover:p-4");

  // Clicking the active chips returns to base: NEW edits write base
  // utilities. Los tokens existentes (md:p-3, md:hover:p-4) se mantienen:
  // desactivar un chip no es una operación de borrado.
  await page.locator(".tw-variants").getByRole("button", { name: "hover", exact: true }).click();
  await page.locator(".tw-variants").getByRole("button", { name: "md", exact: true }).click();
  await padRow.locator("select").last().selectOption("5");
  await page.waitForTimeout(400);
  h1Class = /<h1[^>]*class="([^"]*)"/.exec(await html())?.[1] ?? "";
  expect(h1Class).toContain("p-5");
  expect(h1Class).not.toContain("md:p-5");
  expect(h1Class).toContain("md:p-3"); // el estilo previo sigue en el documento
  expect(h1Class).toContain("md:hover:p-4");
});
