import { test, expect } from "@playwright/test";
import { UTILITY_SPECS } from "../src/core/specs";
import { writeProperty } from "../src/core/inspector";
import { scaleOptionsFor } from "../src/ui/Inspector";
import { DEFAULT_PALETTE } from "../src/core/colors";

/**
 * Contrato de especificación: toda clase que el inspector puede emitir debe
 * existir en el Tailwind v4 real (verificado contra el runtime del proyecto,
 * no contra una lista a mano). Cubre la familia de bugs «keywords sin
 * prefijo» (cursor→`pointer`, justify→`start`, …) y los valores inválidos
 * de los desplegables (`w-none`, `max-w-auto`, `rounded-px`, `aspect-4`…).
 */

/** Recolecta todo lo que la UI puede escribir, con y sin variante. */
function collectEmittableClasses(): string[] {
  const themeColorNames = DEFAULT_PALETTE.map((c) => c.name);
  const emitted = new Set<string>();
  for (const spec of UTILITY_SPECS) {
    const values = new Set<string>();
    for (const k of spec.keywords ?? []) values.add(k.value);
    for (const o of scaleOptionsFor(spec, themeColorNames)) values.add(o.value);
    const sides = spec.prefixMap ? Object.keys(spec.prefixMap) : ["all"];
    for (const side of sides) {
      for (const value of values) {
        for (const variants of [[], ["md"]]) {
          try {
            for (const cls of writeProperty([], spec, { variants, side, value })) {
              emitted.add(cls);
            }
          } catch {
            // Combinaciones lado/valor no aplicables: se ignoran.
          }
        }
      }
    }
  }
  return [...emitted];
}

test("every inspector-emitted utility exists in Tailwind v4", async ({ page }) => {
  const emitted = collectEmittableClasses();
  expect(emitted.length).toBeGreaterThan(300);

  // Clases que emiten rutas especiales (selector de assets, degradados): se
  // comprueban igual contra el runtime real.
  emitted.push(
    "bg-[url(photo.jpg)]",
    "bg-[url(https://example.com/x.png)]",
    // Capa ::before de los efectos de fondo (bgFx): todas deben existir.
    "before:absolute",
    "before:inset-0",
    "before:-z-10",
    "before:content-['']",
    "before:bg-cover",
    "before:bg-[url(photo.jpg)]",
    "before:blur-md",
    "before:drop-shadow-lg",
    "isolate",
    "relative",
  );

  await page.goto("/");
  await page.waitForSelector(".tw-app");

  const report = await page.evaluate(async (classes: string[]) => {
    const iframe = document.createElement("iframe");
    iframe.setAttribute("aria-hidden", "true");
    iframe.style.cssText = "position:fixed;left:-10000px;top:0;width:1200px;height:800px;border:0";
    const body = classes.map((c) => `<div class="${c}"></div>`).join("\n");
    iframe.srcdoc = `<!doctype html><html><head><meta charset="UTF-8">
<style type="text/tailwindcss">@import "tailwindcss";</style>
<script src="/tailwind-browser.js"></script></head><body>${body}</body></html>`;
    document.body.appendChild(iframe);
    const esc = (c: string): string => c.replace(/[.*+?^\${}()|[\]\\/-]/g, "\\$&");
    const started = Date.now();
    let last = "";
    let css = "";
    await new Promise<void>((resolve) => {
      const tick = (): void => {
        const doc = iframe.contentDocument;
        const styles = doc ? Array.from(doc.head.querySelectorAll("style")) : [];
        css = styles
          .filter((s) => s.getAttribute("type") !== "text/tailwindcss")
          .map((s) => s.textContent ?? "")
          .join("\n");
        const flat = css.replace(/\\/g, "");
        if (flat.length > 400 && flat === last) return resolve();
        last = flat;
        if (Date.now() - started > 30000) return resolve();
        setTimeout(tick, 100);
      };
      setTimeout(tick, 150);
    });
    const flat = css.replace(/\\/g, "");
    const missing: string[] = [];
    for (const c of classes) {
      const re = new RegExp("\\." + esc(c) + "(?=[{,:\\s)])");
      if (!re.test(flat)) missing.push(c);
    }
    iframe.remove();
    return { missing, checked: classes.length };
  }, emitted);

  // Cualquier clase ausente es un bug de la tabla de specs, no del test.
  expect(report.missing).toEqual([]);
});
