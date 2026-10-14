import { describe, expect, it } from "vitest";
import { parseClass, splitClassAttribute, joinClassAttribute, getUtilityValue, formatClass } from "../src/core/classes";
import { readProperty, writeProperty, buildUtilityBase } from "../src/core/inspector";
import { SPECS_BY_ID } from "../src/core/specs";
import { History } from "../src/core/history";

describe("class tokens", () => {
  it("splits and joins class attributes", () => {
    expect(splitClassAttribute("  p-4   md:p-2 ")).toEqual(["p-4", "md:p-2"]);
    expect(joinClassAttribute(["a", "b", "a"])).toBe("a b");
  });

  it("parses variants in canonical order", () => {
    const parsed = parseClass("md:hover:bg-red-500");
    expect(parsed.variants).toEqual(["md", "hover"]);
    expect(parsed.base).toBe("bg-red-500");
    expect(parsed.arbitrary).toBe(false);
  });

  it("handles arbitrary values containing colons", () => {
    const parsed = parseClass("grid-cols-[repeat(3,minmax(0,1fr))]");
    expect(parsed.variants).toEqual([]);
    expect(parsed.arbitrary).toBe(true);
    const withVariant = parseClass("lg:grid-cols-[repeat(2,1fr)]");
    expect(withVariant.variants).toEqual(["lg"]);
    expect(withVariant.base).toBe("grid-cols-[repeat(2,1fr)]");
  });

  it("formats tokens", () => {
    expect(formatClass(["md", "hover"], "bg-blue-500")).toBe("md:hover:bg-blue-500");
  });
});

describe("getUtilityValue", () => {
  it("finds the current value for a variant set", () => {
    const classes = ["p-4", "md:p-8", "text-center", "unknown-class"];
    expect(getUtilityValue(classes, [], ["p"]).value).toBe("4");
    expect(getUtilityValue(classes, ["md"], ["p"]).value).toBe("8");
    expect(getUtilityValue(classes, [], ["px"]).value).toBeNull();
  });
});

describe("inspector writeProperty", () => {
  it("sets a keyword property and replaces the old one", () => {
    const display = SPECS_BY_ID["display"]!;
    const out = writeProperty(["block", "p-4"], display, { variants: [], side: "all", value: "flex" });
    expect(out).toContain("flex");
    expect(out).not.toContain("block");
    expect(out).toContain("p-4");
  });

  it("keeps other font-size/text-align/text-color tokens apart", () => {
    const size = SPECS_BY_ID["fontSize"]!;
    const align = SPECS_BY_ID["textAlign"]!;
    const color = SPECS_BY_ID["textColor"]!;
    let classes = writeProperty([], size, { variants: [], side: "all", value: "lg" });
    classes = writeProperty(classes, color, { variants: [], side: "all", value: "red-500" });
    classes = writeProperty(classes, align, { variants: [], side: "all", value: "center" });
    expect(classes).toEqual(expect.arrayContaining(["text-lg", "text-red-500", "text-center"]));
  });

  it("replaces a conflicting side value", () => {
    const padding = SPECS_BY_ID["padding"]!;
    let classes = writeProperty([], padding, { variants: [], side: "x", value: "4" });
    classes = writeProperty(classes, padding, { variants: [], side: "x", value: "8" });
    expect(classes).toEqual(["px-8"]);
  });

  it("expands an all-sides value when setting one side", () => {
    const padding = SPECS_BY_ID["padding"]!;
    let classes = writeProperty([], padding, { variants: [], side: "all", value: "4" });
    classes = writeProperty(classes, padding, { variants: [], side: "t", value: "8" });
    expect(classes).toEqual(expect.arrayContaining(["pt-8", "pr-4", "pb-4", "pl-4", "px-4", "py-4"]));
    expect(classes).not.toContain("p-4");
  });

  it("replaces the same property at other breakpoints (one value per property)", () => {
    // Regresión de los chips de variante: escribir en md debe reemplazar el
    // valor de la MISMA propiedad en sm (no apilar sm:p-2 + md:p-3).
    const padding = SPECS_BY_ID["padding"]!;
    let classes = writeProperty([], padding, { variants: ["sm"], side: "all", value: "2" });
    expect(classes).toEqual(["sm:p-2"]);
    classes = writeProperty(classes, padding, { variants: ["md"], side: "all", value: "3" });
    expect(classes).toEqual(["md:p-3"]);

    // Los estados se respetan: sm:hover:p-4 no se toca al escribir md:p-3.
    classes = ["sm:hover:p-4"];
    classes = writeProperty(classes, padding, { variants: ["md"], side: "all", value: "3" });
    expect(classes).toEqual(["sm:hover:p-4", "md:p-3"]);

    // Otras propiedades en otros breakpoints se conservan (sm:w-1/2 no es de
    // la familia del padding, así que no se toca).
    classes = writeProperty(["sm:w-1/2"], padding, { variants: ["md"], side: "all", value: "3" });
    expect(classes).toEqual(["sm:w-1/2", "md:p-3"]);

    // Sin breakpoint en la escritura, el comportamiento no cambia.
    classes = writeProperty(["sm:p-2"], padding, { variants: [], side: "all", value: "4" });
    expect(classes).toEqual(["sm:p-2", "p-4"]);
  });

  it("keeps unspecific side values when setting all sides", () => {
    const padding = SPECS_BY_ID["padding"]!;
    let classes = writeProperty([], padding, { variants: [], side: "t", value: "2" });
    classes = writeProperty(classes, padding, { variants: [], side: "all", value: "6" });
    expect(classes).toEqual(["p-6"]);
  });

  it("applies breakpoint variants", () => {
    const width = SPECS_BY_ID["width"]!;
    const out = writeProperty(["w-full"], width, { variants: ["md"], side: "all", value: "1/2" });
    expect(out).toEqual(["w-full", "md:w-1/2"]);
  });

  it("preserves unknown classes", () => {
    const display = SPECS_BY_ID["display"]!;
    const out = writeProperty(["my-unknown", "x-clamped-by-tool"], display, { variants: [], side: "all", value: "grid" });
    expect(out).toEqual(expect.arrayContaining(["my-unknown", "x-clamped-by-tool", "grid"]));
  });

  it("clears a property when value is null", () => {
    const display = SPECS_BY_ID["display"]!;
    const out = writeProperty(["flex", "hover:flex"], display, { variants: [], side: "all", value: null });
    expect(out).toEqual(["hover:flex"]);
  });

  it("does not remove border colors when changing border width", () => {
    const width = SPECS_BY_ID["borderWidth"]!;
    let classes = ["border", "border-red-500"];
    classes = writeProperty(classes, width, { variants: [], side: "all", value: "2" });
    expect(classes).toContain("border-red-500");
    expect(classes).toContain("border-2");
  });

  it("reads values back", () => {
    const padding = SPECS_BY_ID["padding"]!;
    const classes = ["p-4", "pt-2"];
    expect(readProperty(classes, padding, [], "t").value).toBe("2");
    expect(readProperty(classes, padding, [], "b").value).toBe("4");
    expect(readProperty(classes, padding, [], "b").inheritedFrom).toBe("p-4");
  });

  it("builds arbitrary utilities for unknown units", () => {
    const padding = SPECS_BY_ID["padding"]!;
    const margin = SPECS_BY_ID["margin"]!;
    expect(buildUtilityBase(padding, "all", "13px")).toBe("p-[13px]");
    expect(buildUtilityBase(padding, "all", "auto")).toBeNull();
    expect(buildUtilityBase(margin, "x", "auto")).toBe("mx-auto");
    const bg = SPECS_BY_ID["bgColor"]!;
    expect(buildUtilityBase(bg, "all", "#ff0000")).toBe("bg-[#ff0000]");
  });
});

// Regresión INC-01/INC-02: las familias de palabras clave deben componer la
// clase completa; antes se emitían sufijos sueltos (`pointer`, `in`, `to-t`…)
// o clases duplicadas (`underline-underline`).
describe("inspector keyword families emit complete utilities", () => {
  const cases: [string, string, string][] = [
    ["cursor", "pointer", "cursor-pointer"],
    ["listStyle", "none", "list-none"],
    ["listStyle", "decimal", "list-decimal"],
    ["whitespace", "nowrap", "whitespace-nowrap"],
    ["transition", "none", "transition-none"],
    ["transition", "colors", "transition-colors"],
    ["transitionTiming", "in", "ease-in"],
    ["transitionTiming", "in-out", "ease-in-out"],
    ["borderStyle", "solid", "border-solid"],
    ["bgGradient", "to-t", "bg-linear-to-t"],
    ["bgSize", "cover", "bg-cover"],
    ["bgPosition", "center", "bg-center"],
    ["bgRepeat", "no-repeat", "bg-no-repeat"],
    ["objectFit", "cover", "object-cover"],
    ["objectPosition", "top", "object-top"],
    ["verticalAlign", "top", "align-top"],
    ["textDecoration", "underline", "underline"],
    ["textDecoration", "none", "no-underline"],
  ];
  for (const [id, value, expected] of cases) {
    it(`${id}: ${value} → ${expected}`, () => {
      const spec = SPECS_BY_ID[id]!;
      const out = writeProperty([], spec, { variants: [], side: "all", value });
      expect(out).toEqual([expected]);
      // Ida y vuelta: el valor debe leerse de nuevo desde la clase emitida.
      expect(readProperty(out, spec, [], "all").value).toBe(value);
    });
  }

  it("textDecoration reemplaza la decoración previa", () => {
    const spec = SPECS_BY_ID["textDecoration"]!;
    const out = writeProperty(["underline", "p-4"], spec, { variants: [], side: "all", value: "line-through" });
    expect(out).toEqual(["p-4", "line-through"]);
  });
});

// Regla general: ninguna familia de keywords puede emitir una clase que
// Tailwind no reconozca. Estas son las familias donde el sufujo necesitaba
// prefijo (verificado además contra el runtime real en
// e2e/tailwind-spec-compliance.spec.ts).
describe("inspector keyword families that need a prefix", () => {
  const cases: [string, string, string][] = [
    ["flexDirection", "row", "flex-row"],
    ["flexDirection", "col-reverse", "flex-col-reverse"],
    ["flexWrap", "wrap", "flex-wrap"],
    ["flexWrap", "wrap-reverse", "flex-wrap-reverse"],
    ["flexGrow", "0", "grow-0"],
    ["flexShrink", "1", "shrink-1"],
    ["fontFamily", "sans", "font-sans"],
    ["fontFamily", "mono", "font-mono"],
    ["textWrap", "wrap", "text-wrap"],
    ["textWrap", "nowrap", "text-nowrap"],
    ["textWrap", "balance", "text-balance"],
    ["blur", "sm", "blur-sm"],
    ["blur", "none", "blur-none"],
    ["maxWidth", "none", "max-w-none"],
    ["aspectRatio", "16/9", "aspect-16/9"],
  ];
  for (const [id, value, expected] of cases) {
    it(`${id}: ${value} → ${expected}`, () => {
      const spec = SPECS_BY_ID[id]!;
      expect(writeProperty([], spec, { variants: [], side: "all", value })).toEqual([expected]);
      expect(readProperty([expected], spec, [], "all").value).toBe(value);
    });
  }

  it("justify-content y align-items no se pisan entre sí", () => {
    // Regresión reportada por el usuario: sin prefijo ambas escribían `start`.
    const justify = SPECS_BY_ID["justifyContent"]!;
    const items = SPECS_BY_ID["alignItems"]!;
    let classes = writeProperty([], items, { variants: [], side: "all", value: "center" });
    classes = writeProperty(classes, justify, { variants: [], side: "all", value: "between" });
    expect(classes).toEqual(expect.arrayContaining(["items-center", "justify-between"]));
    expect(classes).not.toContain("center");
    expect(readProperty(classes, items, [], "all").value).toBe("center");
    expect(readProperty(classes, justify, [], "all").value).toBe("between");
  });

  it("rechaza valores que Tailwind no tiene", () => {
    expect(buildUtilityBase(SPECS_BY_ID["maxWidth"]!, "all", "auto")).toBeNull(); // max-w-auto no existe
    expect(buildUtilityBase(SPECS_BY_ID["maxHeight"]!, "all", "auto")).toBeNull();
    expect(buildUtilityBase(SPECS_BY_ID["gap"]!, "all", "auto")).toBeNull(); // gap-auto no existe
    expect(buildUtilityBase(SPECS_BY_ID["aspectRatio"]!, "all", "4")).toBe("aspect-[4]");
    expect(buildUtilityBase(SPECS_BY_ID["width"]!, "all", "auto")).toBe("w-auto");
    expect(buildUtilityBase(SPECS_BY_ID["margin"]!, "all", "auto")).toBe("m-auto");
    // «px» como ancho de borde = 1px → el prefijo solo (`border`), no `border-px`.
    expect(buildUtilityBase(SPECS_BY_ID["borderWidth"]!, "all", "px")).toBe("border");
    expect(buildUtilityBase(SPECS_BY_ID["borderWidth"]!, "x", "px")).toBe("border-x");
  });

  it("text color no se come text-wrap", () => {
    const color = SPECS_BY_ID["textColor"]!;
    const out = writeProperty(["text-wrap", "text-balance", "text-red-500"], color, {
      variants: [],
      side: "all",
      value: "blue-500",
    });
    expect(out).toEqual(["text-wrap", "text-balance", "text-blue-500"]);
  });

  it("bgImage escribe y lee bg-[url(asset)]", () => {
    const spec = SPECS_BY_ID["bgImage"]!;
    const out = writeProperty(["bg-red-500", "bg-cover"], spec, { variants: [], side: "all", value: "hero.jpg" });
    expect(out).toEqual(["bg-red-500", "bg-cover", "bg-[url(hero.jpg)]"]);
    expect(readProperty(out, spec, [], "all").value).toBe("hero.jpg");
    // Limpiar elimina solo la imagen de fondo.
    const cleared = writeProperty(out, spec, { variants: [], side: "all", value: null });
    expect(cleared).toEqual(["bg-red-500", "bg-cover"]);
  });
});

// Regresión INC-03/INC-04: color de borde y de fondo comparten prefijo con
// ancho/estilo/tamaño; la especificación de color no debe borrarlos.
describe("inspector shared-prefix families", () => {
  it("border color keeps border width and style tokens", () => {
    const color = SPECS_BY_ID["borderColor"]!;
    const out = writeProperty(["border-2", "border-solid", "border-red-500"], color, {
      variants: [],
      side: "all",
      value: "blue-500",
    });
    expect(out).toEqual(["border-2", "border-solid", "border-blue-500"]);
  });

  it("border color reads sided tokens correctly", () => {
    const color = SPECS_BY_ID["borderColor"]!;
    expect(readProperty(["border-x-red-500"], color, [], "x").value).toBe("red-500");
    expect(readProperty(["border-2"], color, [], "all").value).toBeNull();
    expect(readProperty(["border-solid"], color, [], "all").value).toBeNull();
  });

  it("background color keeps size/position/repeat tokens", () => {
    const bg = SPECS_BY_ID["bgColor"]!;
    const out = writeProperty(["bg-cover", "bg-center", "bg-no-repeat", "bg-red-500"], bg, {
      variants: [],
      side: "all",
      value: "blue-500",
    });
    expect(out).toEqual(["bg-cover", "bg-center", "bg-no-repeat", "bg-blue-500"]);
    expect(readProperty(["bg-fixed"], bg, [], "all").value).toBeNull();
  });
});

describe("history", () => {
  it("records undo/redo transactions", () => {
    const state = { count: 0 };
    const history = new History<{ count: number }>(() => state);
    history.transact("first", () => {
      state.count = 1;
    });
    history.transact("second", () => {
      state.count = 2;
    });
    expect(history.canUndo).toBe(true);
    const undo1 = history.undo(state);
    expect(undo1?.state.count).toBe(1);
    const redo1 = history.redo({ count: 1 });
    expect(redo1?.state.count).toBe(2);
  });

  it("coalesces rapid edits with the same key", () => {
    const state = { text: "" };
    const history = new History<{ text: string }>(() => state);
    history.transact("typing", () => {
      state.text = "a";
    }, "text-edit");
    history.transact("typing", () => {
      state.text = "ab";
    }, "text-edit");
    history.transact("typing", () => {
      state.text = "abc";
    }, "text-edit");
    const undo = history.undo(state);
    expect(undo?.state.text).toBe("");
    expect(history.canUndo).toBe(false);
  });

  it("does not record anything for no-op transactions", () => {
    const state = { v: 1 };
    const history = new History<{ v: number }>(() => state);
    history.begin("noop");
    history.commit();
    expect(history.canUndo).toBe(false);
  });
});
