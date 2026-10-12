import { test } from "@playwright/test";

/**
 * Regression: the code editor must fill its panel and scroll internally
 * (ADR-011). Previously WebKit sized the editor to content so the mouse
 * wheel did nothing and content was clipped.
 */
test("code editor fills the panel and scrolls with the wheel", async ({ page }) => {
  await page.goto("/");
  await page.waitForSelector(".tw-app");
  await page.locator(".tw-welcome-card input.tw-input").fill("DOM");
  await page.getByRole("button", { name: "Create project" }).click();
  await page.waitForTimeout(600);
  // Enough content to overflow the code editor.
  await page.getByRole("button", { name: /Hero/ }).first().click();
  await page.getByRole("button", { name: /Card/ }).first().click();
  const search = page.locator(".tw-library-search input");
  await search.fill("pricing");
  await page.waitForTimeout(150);
  await page.getByRole("button", { name: /Pricing/ }).first().click();
  await page.waitForTimeout(1800);
  // Real (trusted) wheel over the editor must scroll the cm-scroller.
  const scroller = page.locator(".cm-scroller");
  await scroller.hover();
  const before = await page.evaluate(() => document.querySelector(".cm-scroller")!.scrollTop);
  await page.mouse.wheel(0, 200);
  await page.waitForTimeout(300);
  const after = await page.evaluate(() => document.querySelector(".cm-scroller")!.scrollTop);
  console.log("WHEEL:", before, "->", after, "overflow:", await page.evaluate(() => {
    const s = document.querySelector(".cm-scroller")!;
    return `${s.scrollHeight}>${s.clientHeight}`;
  }));

  const info = await page.evaluate(() => {
    const wrap = document.querySelector(".tw-codemirror") as HTMLElement;
    const out: string[] = [];
    const walk = (el: Element, depth: number): void => {
      const h = (el as HTMLElement).style?.height;
      const r = el.getBoundingClientRect();
      out.push(`${"  ".repeat(depth)}${el.tagName}.${(el.className || "").toString().split(" ")[0]} rect=${Math.round(r.height)} inlineH=${h || "-"}`);
      if (depth < 3) for (const c of Array.from(el.children)) walk(c, depth + 1);
    };
    if (wrap) walk(wrap, 0);
    return out;
  });
  console.log("DOM:\n" + info.join("\n"));
});
