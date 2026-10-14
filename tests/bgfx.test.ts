import { describe, it, expect } from "vitest";
import {
  applyBackgroundEffect,
  findBackgroundImage,
  readBackgroundEffect,
  setBackgroundImageToken,
  BG_LAYER_CLASSES,
} from "../src/core/bgFx";
import { writeProperty } from "../src/core/inspector";
import { SPECS_BY_ID } from "../src/core/specs";

describe("background effects (::before layer)", () => {
  it("encuentra la imagen plana y la de la capa", () => {
    expect(findBackgroundImage(["p-4", "bg-[url(hero.jpg)]"])).toBe("hero.jpg");
    expect(findBackgroundImage(["before:bg-[url(hero.jpg)]", "before:blur-md"])).toBe("hero.jpg");
    expect(findBackgroundImage(["p-4"])).toBeNull();
  });

  it("aplica blur moviendo la imagen a la capa", () => {
    const out = applyBackgroundEffect(["p-4", "bg-[url(hero.jpg)]"], "before:blur-md");
    expect(out).toEqual(["p-4", ...BG_LAYER_CLASSES, "before:bg-[url(hero.jpg)]", "before:blur-md"]);
    expect(readBackgroundEffect(out)).toBe("before:blur-md");
  });

  it("quitar el efecto devuelve la imagen plana", () => {
    const withFx = applyBackgroundEffect(["bg-[url(hero.jpg)]"], "before:drop-shadow-lg");
    const out = applyBackgroundEffect(withFx, null);
    expect(out).toEqual(["bg-[url(hero.jpg)]"]);
    expect(readBackgroundEffect(out)).toBeNull();
  });

  it("sin imagen no hace nada", () => {
    const classes = ["p-4", "text-center"];
    expect(applyBackgroundEffect(classes, "before:blur-sm")).toBe(classes);
  });

  it("cambiar la imagen con efecto activo la recoloca en la capa", () => {
    let classes = applyBackgroundEffect(["bg-[url(old.jpg)]"], "before:blur-md");
    classes = setBackgroundImageToken(classes, "new.jpg");
    expect(findBackgroundImage(classes)).toBe("new.jpg");
    expect(classes).toContain("before:bg-[url(new.jpg)]");
    expect(classes).not.toContain("bg-[url(old.jpg)]");
    expect(readBackgroundEffect(classes)).toBe("before:blur-md");
  });

  it("cambiar la imagen sin efecto la deja plana", () => {
    const out = setBackgroundImageToken(["p-4", "bg-[url(old.jpg)]"], "new.jpg");
    expect(out).toEqual(["p-4", "bg-[url(new.jpg)]"]);
  });

  it("quitar la imagen conserva el resto", () => {
    const out = setBackgroundImageToken(["p-4", "bg-cover", "bg-[url(old.jpg)]"], null);
    expect(out).toEqual(["p-4", "bg-cover"]);
  });

  it("bg-size/position/repeat no se comen la imagen de fondo", () => {
    // Regresión: al cargar una imagen de fondo no se podía cambiar size,
    // position ni repeat porque esas specs trataban bg-[url(...)] como valor
    // arbitrario propio y lo borraban al escribir.
    let classes = ["bg-[url(hero.jpg)]"];
    classes = writeProperty(classes, SPECS_BY_ID["bgSize"]!, { variants: [], side: "all", value: "cover" });
    classes = writeProperty(classes, SPECS_BY_ID["bgPosition"]!, { variants: [], side: "all", value: "center" });
    classes = writeProperty(classes, SPECS_BY_ID["bgRepeat"]!, { variants: [], side: "all", value: "no-repeat" });
    expect(classes).toEqual(["bg-[url(hero.jpg)]", "bg-cover", "bg-center", "bg-no-repeat"]);
  });
});
