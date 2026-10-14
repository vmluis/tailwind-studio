/**
 * Previsualización en el navegador — Helpers puros.
 *
 * El servidor local (Rust) sirve el directorio `.preview` del proyecto; la URL
 * de inicio debe apuntar a la página ACTIVA, no siempre a la portada.
 */

export interface PreviewStartPage {
  fileName: string;
  hidden?: boolean;
}

/**
 * URL de inicio de la previsualización. Si la página activa está oculta no se
 * exporta, así que caemos a index.html para no acabar en un 404.
 */
export function previewStartUrl(
  activePage: PreviewStartPage | null,
  port: number,
): string {
  const file = activePage && !activePage.hidden ? activePage.fileName : "index.html";
  return `http://127.0.0.1:${port}/${file}`;
}
