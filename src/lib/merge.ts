import type { ParseResult, ParsedBlock, Question } from "./types";
import { newId, normalizeKey } from "./text";

/**
 * Elimina duplicados (mismo enunciado normalizado) y resuelve la respuesta
 * correcta combinando la información de todos los intentos.
 * Las opciones se comparan por TEXTO (Moodle puede barajarlas entre intentos).
 */
export function mergeBlocks(blocks: ParsedBlock[]): ParseResult {
  const groups = new Map<string, ParsedBlock[]>();
  for (const b of blocks) {
    const key = normalizeKey(b.question) || `__vacio_${groups.size}`;
    const list = groups.get(key);
    if (list) list.push(b);
    else groups.set(key, [b]);
  }

  const questions: Question[] = [];

  for (const list of groups.values()) {
    const base = list[0];
    const baseKeys = base.options.map(normalizeKey);

    const answerKeys = new Set<string>();
    const wrongKeys = new Set<string>();
    const issues = new Set<string>();

    for (const b of list) {
      b.issues.forEach((i) => issues.add(i));
      if (b.answerIndex !== null && b.options[b.answerIndex] !== undefined) {
        answerKeys.add(normalizeKey(b.options[b.answerIndex]));
      }
      for (const w of b.wrongIndexes) {
        if (b.options[w] !== undefined) wrongKeys.add(normalizeKey(b.options[w]));
      }
    }

    // Si la estructura de algún bloque estaba bien, no arrastramos sus problemas
    // estructurales cuando otro bloque idéntico sí está completo.
    const hasCleanBlock = list.some((b) => b.issues.length === 0);
    let finalIssues = hasCleanBlock ? [] : [...issues];
    let correctIndex: number | null = null;
    let reason: string | undefined;

    if (answerKeys.size > 1) {
      reason = "La misma pregunta tiene respuestas distintas entre intentos.";
    } else if (answerKeys.size === 1) {
      const key = [...answerKeys][0];
      const idx = baseKeys.indexOf(key);
      if (idx === -1) {
        reason = "La respuesta correcta no coincide con las opciones del primer intento.";
      } else if (wrongKeys.has(key)) {
        correctIndex = idx;
        reason = "Una opción marcada como correcta aparece como incorrecta en otro intento.";
      } else {
        correctIndex = idx;
      }
    } else {
      // Deducción: solo queda una opción que no ha sido descartada.
      const remaining = baseKeys
        .map((k, i) => ({ k, i }))
        .filter(({ k }) => !wrongKeys.has(k));
      if (wrongKeys.size > 0 && remaining.length === 1 && baseKeys.length >= 3) {
        correctIndex = remaining[0].i;
      } else {
        reason = "No se pudo determinar la respuesta correcta.";
      }
    }

    const reasons = [...finalIssues];
    if (reason) reasons.push(reason);
    finalIssues = reasons;

    questions.push({
      id: newId(),
      text: base.question,
      options: [...base.options],
      correctIndex,
      review: finalIssues.length > 0 || correctIndex === null,
      reviewReason: finalIssues.length ? finalIssues.join(" ") : undefined,
    });
  }

  return {
    questions,
    blocks: blocks.length,
    unique: questions.length,
    toReview: questions.filter((q) => q.review).length,
    duplicates: blocks.length - questions.length,
  };
}
