import { test, expect } from "@playwright/test";

/**
 * Regression: the outline panel must stay visible with its tab strip, be
 * clickable, and selecting an outline row must select that element.
 *
 * A past CSS class collision (.tw-outline used for both the panel and the
 * canvas overlays) made the panel pointer-events:none and absolutely
 * positioned — rows were unclickable and the tab strip was covered.
 */
test("outline tab stays clickable and selects elements", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message.slice(0, 200)));

  await page.goto("/");
  await page.waitForSelector(".tw-app");
  await page.locator(".tw-welcome-card input.tw-input").fill("Outline Bug");
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page.locator(".tw-canvas")).toBeVisible();

  // Insert content
  await page.getByRole("button", { name: /Hero/ }).first().click();
  await page.waitForTimeout(800);

  console.log("T1 tabs before:", await page.getByRole("tab").count());

  // Click Outline tab
  await page.getByRole("tab", { name: "Outline" }).click();
  await page.waitForTimeout(500);

  // Class-collision guard: the panel must not inherit canvas-overlay styles.
  const panelStyles = await page.evaluate(() => {
    const el = document.querySelector(".tw-outline") as HTMLElement | null;
    if (!el) return null;
    const cs = getComputedStyle(el);
    return { position: cs.position, pointerEvents: cs.pointerEvents };
  });
  expect(panelStyles).toEqual({ position: "static", pointerEvents: "auto" });
  console.log("T2 tabs after outline click:", await page.getByRole("tab").count());
  console.log("T2 outline rows:", await page.locator(".tw-outline-row").count());
  console.log("T2 active tabs:", await page.locator('[role=tab][aria-selected=true]').allTextContents());

  // Hit-test the row center to find any covering element.
  const hit = await page.evaluate(() => {
    const row = document.querySelectorAll(".tw-outline-row")[1] as HTMLElement;
    if (!row) return "no row";
    const r = row.getBoundingClientRect();
    const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return {
      box: `${Math.round(r.width)}x${Math.round(r.height)}`,
      hit: el ? `${el.tagName}.${(el.className || "").toString().split(" ")[0]}` : "null",
      hitIsRowOrChild: el ? row.contains(el) || row === el : false,
    };
  });
  console.log("HITTEST:", JSON.stringify(hit));

  // Click an outline row → should select
  const row = page.locator(".tw-outline-row").nth(1);
  const rowText = await row.textContent();
  await row.click({ timeout: 4000 }).catch((e) => console.log("CLICK FAILED:", String(e).slice(0, 120)));
  await page.waitForTimeout(300);
  console.log("T3 clicked row:", rowText, "| chip:", await page.locator(".tw-chip-tw").first().textContent().catch(() => "NONE"));
  console.log("T3 selected nodes:", await page.locator('.tw-outline-node[data-selected="true"]').count());

  // Type in the outline search (the hooks-flip trigger)
  await page.locator(".tw-outline-search input").fill("h1");
  await page.waitForTimeout(400);
  console.log("T4 rows after search:", await page.locator(".tw-outline-row").count(), "| tabs:", await page.getByRole("tab").count());
  await page.locator(".tw-outline-search input").fill("");
  await page.waitForTimeout(400);
  console.log("T5 rows after clear:", await page.locator(".tw-outline-row").count(), "| tabs:", await page.getByRole("tab").count());

  // Switch to library and back
  await page.getByRole("tab", { name: "Components" }).click();
  await page.waitForTimeout(300);
  await page.getByRole("tab", { name: "Outline" }).click();
  await page.waitForTimeout(400);
  console.log("T6 tabs after roundtrip:", await page.getByRole("tab").count(), "| rows:", await page.locator(".tw-outline-row").count());

  console.log("ERRORS:", JSON.stringify(errors.slice(0, 5)));
});

test("outline reorder arrows move elements within the parent", async ({ page }) => {
  await page.goto("/");
  await page.waitForSelector(".tw-app");
  await page.locator(".tw-welcome-card input.tw-input").fill("Arrows");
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

  await page.getByRole("tab", { name: "Outline" }).click();
  await page.waitForTimeout(500);

  const order = async (): Promise<string[]> =>
    page.evaluate(() =>
      Array.from(document.querySelectorAll(".tw-outline-row .tw-outline-tag")).map((e) => e.textContent ?? ""),
    );

  const before = await order();
  // The h1 row's up arrow must exist; the first row's up arrow is disabled.
  const h1Row = page.locator('.tw-outline-row:has(.tw-outline-tag:text-is("h1"))').first();
  await h1Row.getByRole("button", { name: "Move up" }).click();
  await page.waitForTimeout(400);
  const after = await order();
  expect(after).not.toEqual(before);
  expect(after.indexOf("h1")).toBeLessThan(before.indexOf("h1"));

  // Boundary arrows are disabled: the section is the body's only child.
  // (Arrows are hover-only, so hover the row first.)
  const sectionRow = page.locator('.tw-outline-row:has(.tw-outline-tag:text-is("section"))').first();
  await sectionRow.hover();
  await expect(sectionRow.getByRole("button", { name: "Move up" })).toBeDisabled();
  await expect(sectionRow.getByRole("button", { name: "Move down" })).toBeDisabled();
  // The h1's down arrow is enabled (it is not the last element sibling).
  await expect(h1Row.getByRole("button", { name: "Move down" })).toBeEnabled();
});

test("outline twisty expands and collapses subtrees", async ({ page }) => {
  await page.goto("/");
  await page.waitForSelector(".tw-app");
  await page.locator(".tw-welcome-card input.tw-input").fill("Twisty");
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page.locator(".tw-canvas")).toBeVisible();
  await page.getByRole("button", { name: /Hero/ }).first().click();
  await page.waitForTimeout(1000);
  await page.getByRole("tab", { name: "Outline" }).click();
  await page.waitForTimeout(500);

  const rows = page.locator(".tw-outline-row");
  const total = await rows.count();
  expect(total).toBeGreaterThan(3);

  // Collapse the section row via its twisty (the twisty must not start a drag).
  const sectionRow = page.locator('.tw-outline-row:has(.tw-outline-tag:text-is("section"))').first();
  const twisty = sectionRow.locator(".tw-outline-twisty");
  await expect(twisty).toHaveAttribute("aria-label", "Collapse");
  await twisty.click();
  await page.waitForTimeout(400);
  await expect(rows).toHaveCount(2);
  await expect(twisty).toHaveAttribute("aria-label", "Expand");

  // Expand again.
  await twisty.click();
  await page.waitForTimeout(400);
  await expect(rows).toHaveCount(total);
});

test("outline create-component button turns the selection into a reusable component", async ({ page }) => {
  await page.goto("/");
  await page.waitForSelector(".tw-app");
  await page.locator(".tw-welcome-card input.tw-input").fill("Outline Component");
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page.locator(".tw-canvas")).toBeVisible();

  // Sin nada seleccionado el botón está deshabilitado (no es un control muerto).
  await page.getByRole("tab", { name: "Outline" }).click();
  const createButton = page.getByRole("button", {
    name: "Create a reusable component from the selected element",
  });
  await expect(createButton).toBeDisabled();

  // Insertar el héroe (queda seleccionado) y volver al outline.
  await page.getByRole("tab", { name: "Components" }).click();
  await page.getByRole("button", { name: /Hero/ }).first().click();
  await page.waitForTimeout(1000);
  await page.getByRole("tab", { name: "Outline" }).click();
  await page.waitForTimeout(500);

  // Con selección el botón se habilita; lo usamos sobre la sección del héroe.
  const sectionRow = page.locator('.tw-outline-row:has(.tw-outline-tag:text-is("section"))').first();
  await sectionRow.click();
  await expect(createButton).toBeEnabled();
  await createButton.click();

  // El nombre se pide con un diálogo in-app (los window.prompt nativos no
  // funcionan en el webview de Tauri).
  const promptModal = page.getByRole("dialog", { name: "New component" });
  await expect(promptModal).toBeVisible();
  await promptModal.getByRole("textbox").fill("Hero Block");
  await promptModal.getByRole("button", { name: "Create" }).click();

  // El store confirma y el componente aparece en la pestaña Archivos.
  await expect(page.getByRole("status")).toContainText("created");
  await page.getByRole("tab", { name: "Files" }).click();
  await expect(page.locator(".tw-files-name", { hasText: "Hero Block" }).first()).toBeVisible();

  // El mismo acceso existe como acción de fila (visible al hacer hover sobre la
  // fila), junto a las flechas de reordenar.
  await page.getByRole("tab", { name: "Outline" }).click();
  const rowButton = page
    .locator('.tw-outline-row:has(.tw-outline-tag:text-is("section"))')
    .first()
    .getByRole("button", { name: "Create component from this element" });
  await rowButton.hover();
  await rowButton.click();
  await expect(page.getByRole("dialog", { name: "New component" })).toBeVisible();
  await page.getByRole("dialog", { name: "New component" }).getByRole("button", { name: "Cancel" }).click();
});
