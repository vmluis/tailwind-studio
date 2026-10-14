/**
 * Live reload: the preview's live-reload script must reload the page when the
 * served version changes. The Rust endpoint is stubbed with page.route so the
 * real shipped script string is under test.
 */
import { test, expect } from "@playwright/test";

test("live-reload script reloads the page when the version changes", async ({ page }) => {
  let version = 1;
  let versionRequests = 0;

  // Stub the preview server's version endpoint.
  await page.route("**/__version", async (route) => {
    versionRequests += 1;
    await route.fulfill({
      status: 200,
      contentType: "text/plain",
      headers: { "cache-control": "no-store" },
      body: String(version),
    });
  });

  // Load the shipped script with a stub document (from the app origin so the
  // relative /__version fetch resolves).
  const { LIVE_RELOAD_SCRIPT } = await import("../src/core/export");
  await page.goto("/");
  await page.setContent(
    `<!doctype html><html><head><script>${LIVE_RELOAD_SCRIPT}</script></head><body><h1>preview</h1></body></html>`,
  );

  // First poll records the baseline version; no reload yet.
  await page.waitForTimeout(1800);
  expect(versionRequests).toBeGreaterThan(0);

  // La recarga ya NO es location.reload(): el script reemplaza el documento con
  // una copia recién descargada (fetch no-store), porque el navegador puede
  // servir el HTML cacheado. Observamos la reescritura del documento.
  await page.evaluate(() => {
    const w = window as unknown as { __docWrites: number };
    w.__docWrites = 0;
    const original = document.write.bind(document);
    document.write = (...args: unknown[]): void => {
      w.__docWrites += 1;
      (original as (...a: unknown[]) => void)(...args);
    };
  });

  // Bump the version as the app would after a rebuild.
  version = 2;
  await page.waitForFunction(
    () => (window as unknown as { __docWrites: number }).__docWrites > 0,
    undefined,
    { timeout: 5000 },
  );
});
