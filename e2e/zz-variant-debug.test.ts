import { test, expect } from "@playwright/test";

test("variant selector debug", async ({ page }) => {
  await page.goto("/");
  await page.waitForSelector(".tw.app, .tw-app");
  await page.locator(".tw-welcome-card input.tw-input").fill("VarDebug");
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page.locator(".tw-canvas")).toBeVisible();
  await page.getByRole("button", { name: /Hero/ }).first().click();
  await page.waitForTimeout(1000);

  // Select the h1.
  await page.frameLocator("iframe.tw-canvas-frame").locator("h1").first().click({ force: true });
  await page.getByRole("tab", { name: "Design" }).click();

  // 1. Base text-align.
  const typography = page.locator(".tw-section", { hasText: "Typography" }).first();
  await typography.locator("summary").click();
  const alignRow = page.locator(".tw-spec-row", { hasText: "Text Align" }).first();
  await alignRow.locator("select").last().selectOption("center");
  await page.waitForTimeout(600);
  const html1 = await page.evaluate(() => document.querySelector(".cm-content")?.textContent ?? "");
  console.log("1. BASE ALIGN:", /class="[^"]*"/.exec(html1)?.[0]?.includes("text-center") ? "text-center ✓" : "MISSING: " + (/class="[^"]*"/.exec(html1)?.[0] ?? ""));

  // 2. Activate the md chip, set a different align.
  const mdChip = page.locator(".tw-variants-chips").first().getByRole("button", { name: "md" });
  await mdChip.click();
  await page.waitForTimeout(200);
  console.log("2. MD CHIP ACTIVE:", await mdChip.getAttribute("class"));
  await alignRow.locator("select").last().selectOption("right");
  await page.waitForTimeout(600);
  const html2 = await page.evaluate(() => document.querySelector(".cm-content")?.textContent ?? "");
  console.log("2. MD ALIGN:", /md:text-right/.test(html2) ? "md:text-right ✓" : "MISSING md variant: " + (/class="[^"]*"/.exec(html2)?.[0] ?? ""));

  // 3. The md row shows "right" when md chip active, base shows "center".
  const mdSelected = await alignRow.locator("select").last().inputValue();
  console.log("3. VALUE WITH MD ACTIVE:", mdSelected);

  // 4. Deactivate md → base value.
  await mdChip.click();
  await page.waitForTimeout(300);
  const baseSelected = await alignRow.locator("select").last().inputValue();
  console.log("4. VALUE BACK TO BASE:", baseSelected);
});
