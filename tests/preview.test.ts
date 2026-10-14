import { describe, it, expect } from "vitest";
import { previewStartUrl } from "../src/core/preview";

describe("previewStartUrl", () => {
  it("abre la página activa, no siempre la portada", () => {
    expect(previewStartUrl({ fileName: "about.html" }, 41731)).toBe(
      "http://127.0.0.1:41731/about.html",
    );
  });

  it("cae a index.html si la página activa está oculta (no se exporta)", () => {
    expect(previewStartUrl({ fileName: "about.html", hidden: true }, 41731)).toBe(
      "http://127.0.0.1:41731/index.html",
    );
  });

  it("cae a index.html si no hay página activa", () => {
    expect(previewStartUrl(null, 41731)).toBe("http://127.0.0.1:41731/index.html");
  });
});
