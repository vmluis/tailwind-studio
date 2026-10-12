import { test, expect } from "@playwright/test";

test("dnd trace", async ({ page }) => {
  const logs: string[] = [];
  page.on("console", (m) => { if (m.text().includes("[DND]")) logs.push(m.text().slice(0, 120)); });
  await page.goto("/");
  await page.waitForSelector(".tw-app");
  await page.locator(".tw-welcome-card input.tw-input").fill("DnD Trace");
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page.locator(".tw-canvas")).toBeVisible();
  await page.waitForTimeout(600);

  const card = page.getByRole("button", { name: /Hero/ }).first();
  await card.scrollIntoViewIfNeeded();
  await page.waitForTimeout(200);
  const cardBox = (await card.boundingBox())!;
  console.log("CARD BOX:", JSON.stringify(cardBox));
  const canvas = (await page.locator(".tw-canvas-stage").boundingBox())!;
  await page.mouse.move(cardBox.x + cardBox.width / 2, cardBox.y + cardBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(cardBox.x + cardBox.width / 2 + 40, cardBox.y + cardBox.height / 2 + 15, { steps: 8 });
  await page.mouse.move(canvas.x + canvas.width / 2, canvas.y + canvas.height / 3, { steps: 10 });
  await page.waitForTimeout(400);
  console.log("GHOST:", await page.locator(".tw-drag-ghost").count(), "DROPLINE:", await page.locator(".tw-drop-line").count());
  await page.mouse.up();
  await page.waitForTimeout(800);
  console.log("LOGS:\n" + logs.slice(-14).join("\n"));
});
