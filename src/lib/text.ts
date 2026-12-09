/** Íconos FontAwesome de Moodle (zona de uso privado) y marcas internas del OCR. */
export const CHECK_RE = /[\uF058\uF00C]/;
export const CROSS_RE = /[\uF057\uF00D]/;
/** Marca interna: radio seleccionado detectado por OCR. */
export const SELECTED_MARK = "\uE001";
/** Marca interna: la línea es una opción completa (ya reunida por posición). */
export const COMPLETE_MARK = "\uE002";
/** Marca interna: la línea es una fila de emparejar (texto de la fila, separador, respuesta). */
export const MATCH_MARK = "\uE004";
export const MATCH_SEP = "\u2016";
export const CHECK_MARK = "\uF058";
export const CROSS_MARK = "\uF057";
const PRIVATE_USE_RE = /[\uE000-\uF8FF]/g;

export function stripIcons(s: string): string {
  return s.replace(PRIVATE_USE_RE, "");
}

/** Limpia espacios raros, mantiene los íconos para poder detectarlos. */
export function cleanLine(s: string): string {
  return s
    .replace(/[\u00A0\u2007\u202F\u200B\u200C\u200D\uFEFF]/g, " ")
    .replace(/[ \t]+/g, " ")
    .trim();
}

/** Clave de comparación: sin mayúsculas, sin tildes, sin espacios extra. */
export function normalizeKey(s: string): string {
  return stripIcons(s)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export function joinText(a: string, b: string): string {
  if (!a) return b;
  if (!b) return a;
  return `${a} ${b}`;
}

export const LETTERS = "ABCDEFGHIJ";

let counter = 0;
export function newId(): string {
  counter += 1;
  return `q${Date.now().toString(36)}${counter}${Math.random().toString(36).slice(2, 5)}`;
}
