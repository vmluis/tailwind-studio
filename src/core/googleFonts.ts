/**
 * Curated Google Fonts catalog (popular families, offline search).
 *
 * Fonts load from fonts.googleapis.com at render time (user-triggered,
 * permitted by AGENTS.md). The catalog itself is embedded so search works
 * offline and no API key is ever shipped.
 */

export interface GoogleFont {
  family: string;
  category: "sans-serif" | "serif" | "display" | "handwriting" | "monospace";
  weights: number[];
}

const W = [300, 400, 500, 600, 700, 800];

export const GOOGLE_FONTS: GoogleFont[] = [
  { family: "Inter", category: "sans-serif", weights: W },
  { family: "Roboto", category: "sans-serif", weights: W },
  { family: "Open Sans", category: "sans-serif", weights: W },
  { family: "Lato", category: "sans-serif", weights: W },
  { family: "Montserrat", category: "sans-serif", weights: W },
  { family: "Poppins", category: "sans-serif", weights: W },
  { family: "Source Sans 3", category: "sans-serif", weights: W },
  { family: "Work Sans", category: "sans-serif", weights: W },
  { family: "DM Sans", category: "sans-serif", weights: W },
  { family: "Nunito", category: "sans-serif", weights: W },
  { family: "Nunito Sans", category: "sans-serif", weights: W },
  { family: "Rubik", category: "sans-serif", weights: W },
  { family: "Manrope", category: "sans-serif", weights: W },
  { family: "Figtree", category: "sans-serif", weights: W },
  { family: "Outfit", category: "sans-serif", weights: W },
  { family: "Plus Jakarta Sans", category: "sans-serif", weights: W },
  { family: "Space Grotesk", category: "sans-serif", weights: W },
  { family: "Karla", category: "sans-serif", weights: W },
  { family: "Mulish", category: "sans-serif", weights: W },
  { family: "Barlow", category: "sans-serif", weights: W },
  { family: "IBM Plex Sans", category: "sans-serif", weights: W },
  { family: "Archivo", category: "sans-serif", weights: W },
  { family: "Public Sans", category: "sans-serif", weights: W },
  { family: "Be Vietnam Pro", category: "sans-serif", weights: W },
  { family: "Schibsted Grotesk", category: "sans-serif", weights: W },
  { family: "Geist", category: "sans-serif", weights: W },
  { family: "Playfair Display", category: "serif", weights: W },
  { family: "Merriweather", category: "serif", weights: W },
  { family: "Lora", category: "serif", weights: W },
  { family: "Source Serif 4", category: "serif", weights: W },
  { family: "PT Serif", category: "serif", weights: W },
  { family: "Noto Serif", category: "serif", weights: W },
  { family: "Crimson Text", category: "serif", weights: W },
  { family: "Libre Baskerville", category: "serif", weights: W },
  { family: "Cormorant Garamond", category: "serif", weights: W },
  { family: "EB Garamond", category: "serif", weights: W },
  { family: "Spectral", category: "serif", weights: W },
  { family: "Fraunces", category: "serif", weights: W },
  { family: "Newsreader", category: "serif", weights: W },
  { family: "Petit Formal Script", category: "handwriting", weights: [400, 700] },
  { family: "Dancing Script", category: "handwriting", weights: [400, 500, 600, 700] },
  { family: "Pacifico", category: "handwriting", weights: [400] },
  { family: "Caveat", category: "handwriting", weights: [400, 500, 600, 700] },
  { family: "Permanent Marker", category: "handwriting", weights: [400] },
  { family: "Satisfy", category: "handwriting", weights: [400] },
  { family: "Great Vibes", category: "handwriting", weights: [400] },
  { family: "Sacramento", category: "handwriting", weights: [400] },
  { family: "Shadows Into Light", category: "handwriting", weights: [400] },
  { family: "Anton", category: "display", weights: [400] },
  { family: "Bebas Neue", category: "display", weights: [400] },
  { family: "Oswald", category: "display", weights: W },
  { family: "Archivo Black", category: "display", weights: [400] },
  { family: "Righteous", category: "display", weights: [400] },
  { family: "Alfa Slab One", category: "display", weights: [400] },
  { family: "Lobster", category: "display", weights: [400] },
  { family: "Bungee", category: "display", weights: [400] },
  { family: "Teko", category: "display", weights: W },
  { family: "Staatliches", category: "display", weights: [400] },
  { family: "Fjalla One", category: "display", weights: [400] },
  { family: "Passion One", category: "display", weights: [400, 700, 800] },
  { family: "JetBrains Mono", category: "monospace", weights: W },
  { family: "Fira Code", category: "monospace", weights: W },
  { family: "Source Code Pro", category: "monospace", weights: W },
  { family: "IBM Plex Mono", category: "monospace", weights: W },
  { family: "Space Mono", category: "monospace", weights: [400, 700] },
  { family: "Roboto Mono", category: "monospace", weights: W },
  { family: "Ubuntu Mono", category: "monospace", weights: W },
  { family: "Inconsolata", category: "monospace", weights: W },
];

export const FONT_CATEGORIES = [
  { value: "sans-serif", label: "Sans" },
  { value: "serif", label: "Serif" },
  { value: "display", label: "Display" },
  { value: "handwriting", label: "Handwriting" },
  { value: "monospace", label: "Monospace" },
] as const;

/** Searches the catalog by family name (case-insensitive substring). */
export function searchFonts(query: string, category?: string): GoogleFont[] {
  const q = query.trim().toLowerCase();
  return GOOGLE_FONTS.filter(
    (f) =>
      (q === "" || f.family.toLowerCase().includes(q)) &&
      (!category || f.category === category),
  );
}

/** Token name for a family ("Open Sans" → "open-sans"). */
export function fontTokenName(family: string): string {
  return family.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}
