import { describe, it, expect } from "vitest";
import { mergeInstanceContent } from "../src/core/componentSync";
import { el, text } from "../src/core/types";
import { useStore } from "../src/state/store";
import { isTextNode, type EditorNode } from "../src/core/types";

function h3Text(root: EditorNode): string {
  let found = "";
  const walk = (n: EditorNode): void => {
    if (n.tag === "h3") {
      found = n.children.filter(isTextNode).map((c) => c.attrs["value"] ?? "").join("");
    }
    n.children.forEach(walk);
  };
  walk(root);
  return found;
}
describe("mergeInstanceContent", () => {
  it("propaga la estructura y el estilo preservando el texto de la instancia", () => {
    const instance = el("div", { classes: ["p-4"], children: [
      el("h3", { classes: ["text-sm"], children: [text("Mi título propio")] }),
      el("p", { classes: ["text-xs"], children: [text("Mi descripción propia")] }),
    ] });
    // La definición cambia de estilo (text-sm → text-lg) y añade una clase.
    const changedDef = el("div", { classes: ["p-8"], children: [
      el("h3", { classes: ["text-lg"], children: [text("Título")] }),
      el("p", { classes: ["text-xs"], children: [text("Descripción")] }),
    ] });
    const merged = mergeInstanceContent(changedDef, instance);
    expect(merged.classes).toEqual(["p-8"]);
    expect(merged.children[0]!.classes).toEqual(["text-lg"]);
    expect(merged.children[0]!.children[0]!.attrs["value"]).toBe("Mi título propio");
    expect(merged.children[1]!.children[0]!.attrs["value"]).toBe("Mi descripción propia");
  });

  it("preserva los src de las imágenes de la instancia", () => {
    const defNode = el("img", { attrs: { src: "default.jpg" }, classes: ["w-16"] });
    const instance = el("img", { attrs: { src: "foto-usuario.jpg" }, classes: ["w-16"] });
    const merged = mergeInstanceContent(defNode, instance);
    expect(merged.attrs["src"]).toBe("foto-usuario.jpg");
  });

  it("conserva los nodos que la definición añade al final", () => {
    const defNode = el("div", { children: [el("p", { children: [text("uno")] }), el("p", { children: [text("dos")] })] });
    const instance = el("div", { children: [el("p", { children: [text("uno instancia")] })] });
    const merged = mergeInstanceContent(defNode, instance);
    expect(merged.children.length).toBe(2);
    expect(merged.children[0]!.children[0]!.attrs["value"]).toBe("uno instancia");
    expect(merged.children[1]!.children[0]!.attrs["value"]).toBe("dos");
  });
});

describe("syncComponentInstances propaga estilo sin pisar contenido", () => {
  it("actualiza dos instancias con textos distintos", () => {
    const state = useStore.getState();
    state.newProject("Sync Test");
    state.insertLibraryComponent("card");
    const cardId = useStore.getState().selectedIds[0]!;
    state.select([cardId]);
    const def = state.createComponentFromSelection("Card")!;
    expect(useStore.getState().project!.components.length).toBe(1);

    // Segunda instancia en la misma página.
    state.clearSelection();
    state.insertComponentInstance(def.id);
    const page = useStore.getState().activePage()!;
    const instances = page.root.children.filter((c) => c.componentInstanceId === def.id);
    expect(instances.length).toBe(2);

    // Cada instancia recibe un texto propio (en el <h3> de la card).
    const headingOf = (root: typeof instances[0]): string | null => {
      let id: string | null = null;
      const walk = (n: { id: string; tag: string; children: unknown[] }): void => {
        if (id === null && n.tag === "h3") id = n.id;
        for (const c of n.children) walk(c as typeof n);
      };
      walk(root);
      return id;
    };
    const h1 = headingOf(instances[0]!);
    const h2 = headingOf(instances[1]!);
    expect(h1 && h2).toBeTruthy();
    state.setTextOf(h1!, "Texto instancia A");
    state.setTextOf(h2!, "Texto instancia B");

    // La definición cambia de estilo (simulando una edición guardada).
    const store = useStore.getState();
    store.project!.components[0]!.root.classes.push("p-8");

    useStore.getState().syncComponentInstances(def.id);

    const after = useStore.getState().activePage()!.root.children.filter(
      (c) => c.componentInstanceId === def.id,
    );
    expect(after.length).toBe(2);
    for (const inst of after) {
      expect(inst.classes).toContain("p-8"); // el estilo se propaga
    }
    // Los textos propios se mantienen (no se pisan con la definición).
    const texts = after.map((i) => {
      let found = "";
      const walk = (n: { tag: string; attrs: Record<string, string>; children: unknown[] }): void => {
        if (n.tag === "h3") {
          const t = n.children.find((c) => (c as { tag: string }).tag === "#text") as
            | { attrs: Record<string, string> }
            | undefined;
          found = t?.attrs["value"] ?? "";
        }
        for (const c of n.children) walk(c as typeof n);
      };
      walk(i);
      return found;
    });
    expect(texts).toContain("Texto instancia A");
    expect(texts).toContain("Texto instancia B");
  });
});

describe("borrador del editor de componentes", () => {
  it("guarda el borrador en la definición y lo cierra", () => {
    const state = useStore.getState();
    state.newProject("Draft Test");
    state.insertLibraryComponent("card");
    const cardId = useStore.getState().selectedIds[0]!;
    state.select([cardId]);
    const def = state.createComponentFromSelection("Draft Card")!;

    useStore.getState().startComponentEdit(def.id);
    const draft = useStore.getState().componentDraft;
    expect(draft).not.toBeNull();
    expect(draft!.defId).toBe(def.id);
    // El borrador es un documento (body) que contiene la definición.
    expect(draft!.root.tag).toBe("body");
    const componentRoot = draft!.root.children[0]!;

    // Las mutaciones se aplican al borrador, no al proyecto.
    const before = useStore.getState().project!.components[0]!.root.classes.join(" ");
    useStore.getState().setClassesOf(componentRoot.id, [...componentRoot.classes, "p-10"]);
    const afterProject = useStore.getState().project!.components[0]!.root.classes.join(" ");
    expect(afterProject).toBe(before); // el proyecto no cambia todavía

    useStore.getState().saveComponentEdit();
    expect(useStore.getState().componentDraft).toBeNull();
    // Al guardar se extrae el elemento raíz del documento borrador.
    expect(useStore.getState().project!.components[0]!.root.classes).toContain("p-10");
    expect(useStore.getState().project!.components[0]!.root.tag).toBe("div");
  });

  it("cerrar sin guardar descarta el borrador", () => {
    const state = useStore.getState();
    state.newProject("Draft Discard");
    state.insertLibraryComponent("card");
    const cardId = useStore.getState().selectedIds[0]!;
    state.select([cardId]);
    const def = state.createComponentFromSelection("Discard Card")!;
    const before = def.root.classes.join(" ");

    useStore.getState().startComponentEdit(def.id);
    const draft = useStore.getState().componentDraft!;
    const componentRoot = draft.root.children[0]!;
    useStore.getState().setClassesOf(componentRoot.id, [...componentRoot.classes, "p-12"]);
    useStore.getState().closeComponentEdit();

    expect(useStore.getState().componentDraft).toBeNull();
    expect(useStore.getState().project!.components[0]!.root.classes.join(" ")).toBe(before);
  });

  it("la página activa durante la edición es la definición", () => {
    const state = useStore.getState();
    state.newProject("Draft Active Page");
    state.insertLibraryComponent("card");
    const cardId = useStore.getState().selectedIds[0]!;
    state.select([cardId]);
    const def = state.createComponentFromSelection("Active Card")!;
    useStore.getState().startComponentEdit(def.id);
    const active = useStore.getState().activePage()!;
    expect(active.id).toBe(`component:${def.id}`);
    // La página activa es el documento borrador: su primer hijo es la card.
    expect(active.root.tag).toBe("body");
    expect(active.root.children[0]!.tag).toBe("div");
  });
});

describe("resolución posicional de props y update con texto de definición", () => {
  it("editar un prop funciona en cualquier instancia (no solo la primera)", () => {
    // Regresión reportada: en la segunda instancia, editar el prop no hacía
    // nada porque targetNodeId apunta a la definición y las instancias se
    // clonan con ids nuevos.
    const state = useStore.getState();
    state.newProject("Prop Any Instance");
    state.insertLibraryComponent("card");
    const cardId = useStore.getState().selectedIds[0]!;
    state.select([cardId]);
    const def = state.createComponentFromSelection("Card")!;
    state.clearSelection();
    state.insertComponentInstance(def.id);
    const instances = useStore.getState().activePage()!.root.children.filter(
      (c) => c.componentInstanceId === def.id,
    );
    expect(instances.length).toBe(2);


    const prop = def.props.find((p) => p.type === "text")!;
    // Editar el prop en la SEGUNDA instancia.
    useStore.getState().setComponentPropValue(instances[1]!.id, prop.id, "Texto propio B");
    const afterEdit = useStore.getState().activePage()!.root.children.find((c) => c.id === instances[1]!.id)!;
    expect(h3Text(afterEdit)).toBe("Texto propio B");
    // La primera instancia no se toca.
    const first = useStore.getState().activePage()!.root.children.find((c) => c.id === instances[0]!.id)!;
    expect(h3Text(first)).toBe("Card title");
  });

  it("update instances adopta el texto nuevo de la definición salvo en textos personalizados", () => {
    const state = useStore.getState();
    state.newProject("Update Text");
    state.insertLibraryComponent("card");
    const cardId = useStore.getState().selectedIds[0]!;
    state.select([cardId]);
    const def = state.createComponentFromSelection("Card")!;
    state.clearSelection();
    state.insertComponentInstance(def.id);
    const instances = useStore.getState().activePage()!.root.children.filter(
      (c) => c.componentInstanceId === def.id,
    );


    // La instancia B personaliza su texto vía prop.
    const prop = def.props.find((p) => p.type === "text")!;
    useStore.getState().setComponentPropValue(instances[1]!.id, prop.id, "Personalizado B");

    // La definición cambia de texto y de estilo (como haría el editor).
    const store = useStore.getState();
    const liveDef = store.project!.components.find((c) => c.id === def.id)!;
    const defH3 = liveDef.root.children.find((c) => c.tag === "h3")!;
    const textChild = defH3.children.find((c) => c.tag === "#text")!;
    textChild.attrs["value"] = "Título nuevo de definición";
    liveDef.root.classes.push("p-9");

    useStore.getState().syncComponentInstances(def.id);

    const after = useStore.getState().activePage()!.root.children.filter(
      (c) => c.componentInstanceId === def.id,
    );
    // Estilo propagado a ambas.
    for (const inst of after) expect(inst.classes).toContain("p-9");
    // Instancia A (sin personalizar): adopta el texto nuevo de la definición.
    expect(h3Text(after[0]!)).toBe("Título nuevo de definición");
    // Instancia B (personalizada): conserva el suyo.
    expect(h3Text(after[1]!)).toBe("Personalizado B");
  });
});
