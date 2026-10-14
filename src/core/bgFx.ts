/**
 * Efectos sobre la imagen de fondo (blur / sombra) que NO afectan al contenido.
 *
 * Un filtro aplicado al elemento borraría también su contenido, así que la
 * imagen se renderiza en una capa `::before` (utilidades `before:` de Tailwind)
 * y el filtro se aplica solo a esa capa:
 *
 *   relative isolate before:absolute before:inset-0 before:-z-10
 *   before:content-[''] before:bg-cover before:bg-[url(asset)]
 *   before:blur-md            ← el efecto
 *
 * Todo son utilidades reales de Tailwind v4 (verificado contra el runtime en
 * e2e/tailwind-spec-compliance.spec.ts); no se genera CSS gestionado.
 */

/** Clases estructurales de la capa `::before` (sin la imagen ni el efecto). */
export const BG_LAYER_CLASSES = [
  "relative",
  "isolate",
  "before:absolute",
  "before:inset-0",
  "before:-z-10",
  "before:content-['']",
  "before:bg-cover",
];

/** Efectos disponibles (valor del selector = token de clase). */
export const BG_EFFECT_CLASSES = [
  "before:blur-sm",
  "before:blur-md",
  "before:blur-lg",
  "before:blur-xl",
  "before:drop-shadow-sm",
  "before:drop-shadow-md",
  "before:drop-shadow-lg",
];

const BG_IMAGE_PLAIN = /^bg-\[url\((.*)\)\]$/;
const BG_IMAGE_LAYER = /^before:bg-\[url\((.*)\)\]$/;

/** True para tokens de imagen de fondo (planos o en la capa). */
export function isBgImageToken(cls: string): boolean {
  return BG_IMAGE_PLAIN.test(cls) || BG_IMAGE_LAYER.test(cls);
}

/** Nombre/URL de la imagen de fondo actual, o null. */
export function findBackgroundImage(classes: string[]): string | null {
  for (const cls of classes) {
    const m = cls.match(BG_IMAGE_PLAIN) ?? cls.match(BG_IMAGE_LAYER);
    if (m) return m[1] ?? null;
  }
  return null;
}

/** Token de efecto activo, o null. */
export function readBackgroundEffect(classes: string[]): string | null {
  for (const cls of classes) {
    if (BG_EFFECT_CLASSES.includes(cls)) return cls;
  }
  return null;
}

/** true si la imagen vive en la capa (hay efecto activo). */
export function hasBackgroundLayer(classes: string[]): boolean {
  return classes.some((c) => BG_IMAGE_LAYER.test(c));
}

/**
 * Escribe (o quita) la imagen de fondo respetando la capa: si hay un efecto
 * activo la imagen se recoloca en la capa; si no, como clase plana.
 */
export function setBackgroundImageToken(classes: string[], value: string | null): string[] {
  const withoutImage = classes.filter((c) => !isBgImageToken(c));
  if (!value) return withoutImage;
  const effect = readBackgroundEffect(withoutImage);
  if (!effect) return [...withoutImage, `bg-[url(${value})]`];
  const stripped = withoutImage.filter(
    (c) => !BG_LAYER_CLASSES.includes(c) && !BG_EFFECT_CLASSES.includes(c),
  );
  return [...stripped, ...BG_LAYER_CLASSES, `before:bg-[url(${value})]`, effect];
}

/**
 * Aplica (o quita) el efecto sobre el fondo. Sin imagen de fondo no hace
 * nada: no tiene sentido una capa vacía.
 */
export function applyBackgroundEffect(classes: string[], effect: string | null): string[] {
  const image = findBackgroundImage(classes);
  if (!image) return classes;
  const stripped = classes.filter(
    (c) => !isBgImageToken(c) && !BG_LAYER_CLASSES.includes(c) && !BG_EFFECT_CLASSES.includes(c),
  );
  if (!effect) return [...stripped, `bg-[url(${image})]`];
  return [...stripped, ...BG_LAYER_CLASSES, `before:bg-[url(${image})]`, effect];
}
