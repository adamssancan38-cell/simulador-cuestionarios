import type { Question } from "./types";

export const isMatching = (q: Question): boolean => q.kind === "matching";
export const isMultiple = (q: Question): boolean => q.kind === "multiple";

/** Índices correctos de una pregunta de varias respuestas, ordenados y sin repetir. */
export function correctSet(q: Question): number[] {
  return [...new Set(q.correctIndexes ?? [])].sort((a, b) => a - b);
}

/** ¿La selección (en cualquier orden) es exactamente el conjunto de respuestas correctas? */
export function sameSelection(q: Question, picked: number[]): boolean {
  const right = correctSet(q);
  const mine = [...new Set(picked)].sort((a, b) => a - b);
  return right.length > 0 && right.length === mine.length && right.every((v, i) => v === mine[i]);
}

/** ¿La pregunta aún necesita que el usuario confirme o elija la respuesta correcta? */
export function needsReview(q: Question): boolean {
  if (isMatching(q)) {
    return q.review || !q.matches || q.matches.length === 0 || q.matches.some((m) => m === null);
  }
  if (isMultiple(q)) return q.review || correctSet(q).length === 0;
  return q.review || q.correctIndex === null;
}

/** ¿Tiene campos vacíos o incompletos que impiden usarla en el simulador? */
export function isIncomplete(q: Question): boolean {
  if (!q.text.trim() || q.options.length < 2 || q.options.some((o) => !o.trim())) return true;
  if (isMatching(q)) {
    return !q.prompts || q.prompts.length < 1 || q.prompts.some((p) => !p.trim());
  }
  return false;
}
