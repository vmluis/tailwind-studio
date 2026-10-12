import { test } from "@playwright/test";

test("layout metrics", async ({ page }) => {
  await page.goto("/");
  await page.waitForSelector(".tw-app");
  await page.locator(".tw-welcome-card input.tw-input").fill("Metrics");
  await page.getByRole("button", { name: "Create project" }).click();
  await page.waitForTimeout(800);
  const info = await page.evaluate(() => {
    const deep = (sel: string) => {
      let el: Element | null = document.querySelector(sel);
      let maxBottom = 0;
      while (el) {
        const r = el.getBoundingClientRect();
        maxBottom = Math.max(maxBottom, r.bottom);
        el = el.parentElement;
      }
      return maxBottom;
    };
    const card = document.querySelector(".tw-component-main");
    const library = document.querySelector(".tw-library") as HTMLElement;
    const panelHost = document.querySelector(".tw-panel-host-left") as HTMLElement;
    return {
      docScrollH: document.documentElement.scrollHeight,
      viewportH: window.innerHeight,
      bodyScrollH: document.body.scrollHeight,
      cardBottom: card ? Math.round(card.getBoundingClientRect().bottom) : -1,
      cardScrollIntoViewY: card ? Math.round(card.getBoundingClientRect().top + window.scrollY) : -1,
      libraryClientH: library?.clientHeight ?? -1,
      libraryScrollH: library?.scrollHeight ?? -1,
      libraryOverflow: library ? getComputedStyle(library).overflow : "?",
      panelHostH: panelHost?.clientHeight ?? -1,
      deepestLeftPanel: deep(".tw-panel-host-left"),
    };
  });
  console.log("METRICS:", JSON.stringify(info, null, 1));
});
