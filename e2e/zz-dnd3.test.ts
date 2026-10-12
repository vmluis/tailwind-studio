import { test, expect } from "@playwright/test";

test("pointer probe", async ({ page }) => {
  await page.goto("/");
  await page.waitForSelector(".tw-app");
  await page.locator(".tw-welcome-card input.tw-input").fill("Probe");
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page.locator(".tw-canvas")).toBeVisible();
  await page.waitForTimeout(500);

  // Instrument the DOM for pointer events.
  await page.evaluate(() => {
    (window as unknown as { __evts: string[] }).__evts = [];
    window.addEventListener("pointerdown", (e) => {
      const t = e.target as HTMLElement;
      (window as unknown as { __evts: string[] }).__evts.push(`down:${t.tagName}.${(t.className || "").toString().split(" ")[0]}`);
    }, true);
    window.addEventListener("pointermove", (e) => {
      const t = e.target as HTMLElement;
      const arr = (window as unknown as { __evts: string[] }).__evts;
      if (arr.filter((x) => x.startsWith("move:")).length < 3) {
        arr.push(`move:${t.tagName}.${(t.className || "").toString().split(" ")[0]}@${Math.round(e.clientX)},${Math.round(e.clientY)}`);
      }
    }, true);
  });

  const card = page.getByRole("button", { name: /Hero/ }).first();
  const box = (await card.boundingBox())!;
  console.log("CARD BOX:", JSON.stringify(box));
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 40, box.y + box.height / 2 + 15, { steps: 6 });
  await page.mouse.up();
  const evts = await page.evaluate(() => (window as unknown as { __evts: string[] }).__evts);
  console.log("EVENTS:", JSON.stringify(evts.slice(0, 8)));
  const hit = await page.evaluate(() => {
    const el = document.elementFromPoint(200, 300);
    return el ? `${el.tagName}.${(el.className || "").toString().split(" ")[0]}` : "null";
  });
  console.log("HIT at 200,300:", hit);
});
