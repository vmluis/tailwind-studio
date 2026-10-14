/**
 * Sincronización de instancias de componente preservando el contenido.
 *
 * Política (requisito del producto): al actualizar instancias se propaga la
 * ESTRUCTURA y el ESTILO de la definición, pero cada instancia conserva su
 * CONTENIDO — los textos que el usuario haya escrito y las imágenes que haya
 * colocado. El recorrido es por posición (las definiciones y sus instancias
 * comparten forma); cuando una definición añade o quita nodos, el contenido se
 * alinea por índice, que es el comportamiento esperado para cambios de estilo
 * puntuales (tamaño de fuente, colores, espaciados…).
 */

import { isElementNode, isTextNode, type EditorNode } from "./types";

/** Atributos que cuentan como «contenido» de la instancia (no estilo). */
const CONTENT_ATTRS = ["src", "href", "poster", "srcset"];

/**
 * Copia el nodo de la definición sobre `target` preservando el contenido de
 * `source` (la instancia). Devuelve el nodo fusionado (nueva identidad).
 */
export function mergeInstanceContent(defNode: EditorNode, source: EditorNode): EditorNode {
  // Nodos de texto: manda el valor de la instancia.
  if (isTextNode(defNode) && isTextNode(source)) {
    return { ...defNode, attrs: { ...defNode.attrs, value: source.attrs["value"] ?? "" } };
  }
  if (!isElementNode(defNode) || !isElementNode(source)) {
    return { ...defNode };
  }
  const merged: EditorNode = {
    ...defNode,
    attrs: { ...defNode.attrs },
    classes: [...defNode.classes],
  };
  // Contenido por atributo: lo que la instancia tenga manda sobre la definición.
  for (const attr of CONTENT_ATTRS) {
    if (source.attrs[attr] !== undefined && defNode.attrs[attr] !== source.attrs[attr]) {
      merged.attrs[attr] = source.attrs[attr];
    }
  }
  // Hijos por posición.
  const n = Math.min(defNode.children.length, source.children.length);
  const children: EditorNode[] = [];
  for (let i = 0; i < n; i++) {
    children.push(mergeInstanceContent(defNode.children[i]!, source.children[i]!));
  }
  // Si la definición añadió nodos al final, se conservan tal cual.
  for (let i = n; i < defNode.children.length; i++) {
    children.push(defNode.children[i]!);
  }
  merged.children = children;
  return merged;
}

/**
 * Traduce un id de la DEFINICIÓN al nodo equivalente de una INSTANCIA.
 *
 * Las instancias se clonan con ids nuevos, así que los `targetNodeId` de los
 * props (que apuntan a la definición) no resuelven directamente en la
 * instancia: hay que buscar por posición. Sin esto, editar un prop en
 * cualquier instancia que no sea la primera no tenía ningún efecto.
 */
export function resolveInstanceNode(
  def: EditorNode,
  instance: EditorNode,
  targetId: string,
): EditorNode | null {
  if (def.id === targetId) return instance;
  const n = Math.min(def.children.length, instance.children.length);
  for (let i = 0; i < n; i++) {
    const found = resolveInstanceNode(def.children[i]!, instance.children[i]!, targetId);
    if (found) return found;
  }
  return null;
}
