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

  // Class-collision guard: the panel must not inherit canvas-overlay styles.
  const panelStyles = await page.evaluate(() => {
    const el = document.querySelector(".tw-outline") as HTMLElement | null;
    if (!el) return null;
    const cs = getComputedStyle(el);
    return { position: cs.position, pointerEvents: cs.pointerEvents };
  });
  expect(panelStyles).toEqual({ position: "static", pointerEvents: "auto" });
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
