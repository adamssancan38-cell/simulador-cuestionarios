import type { Question } from "./types";

export const isMatching = (q: Question): boolean => q.kind === "matching";

/** ¿La pregunta aún necesita que el usuario confirme o elija la respuesta correcta? */
export function needsReview(q: Question): boolean {
  if (isMatching(q)) {
    return q.review || !q.matches || q.matches.length === 0 || q.matches.some((m) => m === null);
  }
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
