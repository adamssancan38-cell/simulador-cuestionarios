import type { ParseResult, ParsedBlock, Question } from "./types";
import { newId, normalizeKey } from "./text";

/**
 * Elimina duplicados (mismo enunciado normalizado) y resuelve la respuesta
 * correcta combinando la información de todos los intentos.
 * Las opciones se comparan por TEXTO (Moodle puede barajarlas entre intentos).
 */
function mergeMatching(list: ParsedBlock[]): Question {
  const base = list[0];
  const prompts = base.matching!.rows.map((r) => r.prompt);
  const promptKeys = prompts.map(normalizeKey);

  // Respuestas disponibles: todas las vistas en cualquier intento, sin repetir, en orden alfabético
  const pool = new Map<string, string>();
  for (const b of list)
    for (const r of b.matching!.rows) {
      const k = normalizeKey(r.answer);
      if (k && !pool.has(k)) pool.set(k, r.answer);
    }
  const poolKeys = [...pool.keys()].sort((a, b) => a.localeCompare(b, "es"));
  const options = poolKeys.map((k) => pool.get(k) as string);

  const reasons = new Set<string>();
  list.forEach((b) => b.issues.forEach((i) => reasons.add(i)));
  const hasCleanBlock = list.some((b) => b.issues.length === 0);
  const issues = hasCleanBlock ? [] : [...reasons];

  const right = promptKeys.map(() => new Set<string>());
  const wrong = promptKeys.map(() => new Set<string>());
  for (const b of list)
    for (const r of b.matching!.rows) {
      const i = promptKeys.indexOf(normalizeKey(r.prompt));
      if (i === -1) continue;
      if (r.state === "correct") right[i].add(normalizeKey(r.answer));
      else if (r.state === "wrong") wrong[i].add(normalizeKey(r.answer));
    }

  const matches: (number | null)[] = promptKeys.map((_, i) => {
    if (right[i].size === 1) return poolKeys.indexOf([...right[i]][0]);
    if (right[i].size > 1) issues.push(`La fila "${prompts[i]}" tiene respuestas distintas entre intentos.`);
    return null;
  });
  // Deducción: si a una fila le queda una sola respuesta posible sin usar, es esa
  matches.forEach((m, i) => {
    if (m !== null) return;
    const free = poolKeys
      .map((k, idx) => ({ k, idx }))
      .filter(({ k, idx }) => !matches.includes(idx) && !wrong[i].has(k));
    if (free.length === 1) matches[i] = free[0].idx;
  });
  if (matches.some((m) => m === null)) issues.push("No se pudo determinar la respuesta correcta de todas las filas.");

  return {
    id: newId(),
    text: base.question,
    options,
    correctIndex: null,
    kind: "matching",
    prompts,
    matches,
    review: issues.length > 0,
    reviewReason: issues.length ? issues.join(" ") : undefined,
  };
}

/**
 * Pregunta de varias respuestas. Se combinan todos los intentos (las opciones se comparan por
 * TEXTO porque Moodle las baraja):
 *  - un intento con nota completa trae el conjunto exacto de respuestas correctas;
 *  - sin intento completo se juntan las palomitas vistas y se pide confirmación, salvo que
 *    todas las opciones ya estén clasificadas (con palomita o con X).
 */
function mergeMultiple(list: ParsedBlock[]): Question {
  const base = list[0];
  const baseKeys = base.options.map(normalizeKey);

  const issues = new Set<string>();
  const hasCleanBlock = list.some((b) => b.issues.length === 0);
  if (!hasCleanBlock) list.forEach((b) => b.issues.forEach((i) => issues.add(i)));

  const seen = new Set<string>();
  const wrong = new Set<string>();
  const fullSets: Set<string>[] = [];
  for (const b of list) {
    // Un bloque sin marca "varias respuestas" pero con una palomita es un intento parcial
    const checkIdx = b.multi ? b.multi.checkIndexes : b.answerIndex !== null ? [b.answerIndex] : [];
    const keys = checkIdx.filter((i) => b.options[i] !== undefined).map((i) => normalizeKey(b.options[i]));
    keys.forEach((k) => seen.add(k));
    if (b.multi?.full) fullSets.push(new Set(keys));
    for (const w of b.wrongIndexes) if (b.options[w] !== undefined) wrong.add(normalizeKey(b.options[w]));
  }

  let right: Set<string> = seen;
  if (fullSets.length > 0) {
    right = fullSets[0];
    const differs = fullSets.some((f) => f.size !== right.size || [...f].some((k) => !right.has(k)));
    if (differs) issues.add("La misma pregunta tiene respuestas correctas distintas entre intentos.");
    if ([...seen].some((k) => !right.has(k))) issues.add("Una opción con palomita no está en el intento con nota completa.");
  } else if (!baseKeys.every((k) => seen.has(k) || wrong.has(k))) {
    issues.add(
      list.some((b) => b.multi?.partial)
        ? "Moodle solo dio nota parcial con las respuestas marcadas: puede haber más de una correcta. Marca las que falten."
        : "No se pudo confirmar que estén todas las respuestas correctas (ningún intento tuvo nota completa)."
    );
  }
  if ([...right].some((k) => wrong.has(k))) issues.add("Una opción aparece como correcta y como incorrecta en distintos intentos.");

  const correctIndexes = baseKeys.map((k, i) => (right.has(k) ? i : -1)).filter((i) => i >= 0);
  if ([...right].some((k) => !baseKeys.includes(k))) issues.add("Una respuesta correcta no coincide con las opciones del primer intento.");
  if (correctIndexes.length === 0) issues.add("No se pudo determinar ninguna respuesta correcta.");

  const list2 = [...issues];
  return {
    id: newId(),
    text: base.question,
    options: [...base.options],
    correctIndex: null,
    kind: "multiple",
    correctIndexes,
    review: list2.length > 0,
    reviewReason: list2.length ? list2.join(" ") : undefined,
  };
}

export function mergeBlocks(blocks: ParsedBlock[]): ParseResult {
  const groups = new Map<string, ParsedBlock[]>();
  for (const b of blocks) {
    const key = b.matching
      ? `match|${normalizeKey(b.question)}|${b.matching.rows.map((r) => normalizeKey(r.prompt)).sort().join("|")}`
      : normalizeKey(b.question) || `__vacio_${groups.size}`;
    const list = groups.get(key);
    if (list) list.push(b);
    else groups.set(key, [b]);
  }

  const questions: Question[] = [];

  for (const list of groups.values()) {
    if (list[0].matching) {
      questions.push(mergeMatching(list));
      continue;
    }
    if (list.some((b) => b.multi)) {
      questions.push(mergeMultiple(list));
      continue;
    }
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
