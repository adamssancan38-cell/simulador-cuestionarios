import type { Question, SimulatorData } from "./types";
import { isIncomplete, isMatching, isMultiple, correctSet, needsReview } from "./questions";
import { LETTERS, newId, normalizeKey } from "./text";

/**
 * Formato TXT para compartir un cuestionario YA CORREGIDO.
 * Es texto plano, se puede abrir y editar en cualquier editor.
 *
 *   #SIMULADOR-TXT v1
 *   #NOMBRE: Estructura de datos
 *
 *   [1] TIPO: UNICA            <- una sola respuesta
 *   Enunciado
 *   A) opción
 *   B) opción
 *   RESPUESTA: B
 *
 *   [2] TIPO: MULTIPLE         <- varias respuestas correctas
 *   Enunciado
 *   A) ...  B) ...  C) ...
 *   RESPUESTA: A, C
 *
 *   [3] TIPO: EMPAREJAR        <- unir cada fila con su respuesta
 *   Enunciado
 *   FILAS:
 *   1. texto de la fila => B
 *   2. otra fila => A
 *   OPCIONES:
 *   A) ...
 *   B) ...
 *
 * RESPUESTA: ?  (o una fila con "=> ?") significa "sin confirmar": al importar queda en revisión.
 *
 * Marca de corrección (opcional). Al mezclar un TXT con PDF, si la misma pregunta está en ambos,
 * se queda la del PDF, SALVO que en el TXT esté marcada como corregida:
 *   - por pregunta, una línea dentro del bloque:  CORREGIDA   (también: CORREGIDA: SI, PREGUNTA CORREGIDA,
 *     RESPUESTA CORREGIDA, CORREGIDO)  — o al final del tipo:  [1] TIPO: UNICA CORREGIDA
 *   - para todo el archivo, en el encabezado:  #CORREGIDO: SI   (o #CORREGIDAS: SI)
 */

export const TXT_HEADER = "#SIMULADOR-TXT";
export const TXT_VERSION = 1;

const flat = (s: string) => s.replace(/\s+/g, " ").trim();

export function isSharedTxt(text: string): boolean {
  return text.replace(/^\uFEFF/, "").trimStart().toUpperCase().startsWith(TXT_HEADER);
}

/* ------------------------------ Exportar ------------------------------ */

export function questionsToTxt(name: string, questions: Question[]): string {
  const out: string[] = [];
  out.push(`${TXT_HEADER} v${TXT_VERSION}`);
  out.push(`#NOMBRE: ${flat(name) || "Cuestionario"}`);
  out.push(`#PREGUNTAS: ${questions.length}`);
  out.push("");

  questions.forEach((q, i) => {
    const n = i + 1;
    const opts = q.options.map((o, k) => `${LETTERS[k]}) ${flat(o)}`);

    if (isMatching(q)) {
      out.push(`[${n}] TIPO: EMPAREJAR`, flat(q.text), "FILAS:");
      (q.prompts ?? []).forEach((p, k) => {
        const m = q.matches?.[k];
        out.push(`${k + 1}. ${flat(p)} => ${m === null || m === undefined ? "?" : LETTERS[m]}`);
      });
      out.push("OPCIONES:", ...opts);
    } else if (isMultiple(q)) {
      const set = correctSet(q);
      out.push(`[${n}] TIPO: MULTIPLE`, flat(q.text), ...opts);
      out.push(`RESPUESTA: ${set.length ? set.map((k) => LETTERS[k]).join(", ") : "?"}`);
    } else {
      out.push(`[${n}] TIPO: UNICA`, flat(q.text), ...opts);
      out.push(`RESPUESTA: ${q.correctIndex === null ? "?" : LETTERS[q.correctIndex]}`);
    }
    if (q.corrected && !needsReview(q)) out.push("CORREGIDA");
    if (needsReview(q) && q.reviewReason) out.push(`NOTA: ${flat(q.reviewReason)}`);
    out.push("");
  });
  return out.join("\r\n");
}

export function downloadTxt(name: string, questions: Question[]): void {
  const text = questionsToTxt(name, questions);
  const blob = new Blob(["\uFEFF" + text], { type: "text/plain;charset=utf-8" });
  const slug =
    normalizeKey(name)
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "cuestionario";
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${slug}.txt`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ------------------------------ Importar ------------------------------ */

const BLOCK_RE = /^\[(\d+)\]\s*(?:TIPO|TYPE)\s*:\s*(.+)$/i;
const OPTION_RE = /^([A-Ja-j])\s*[).]\s+(.*)$/;
const ROW_RE = /^(\d+)\s*[.)]\s*(.*?)\s*(?:=>|→|->)\s*([A-Ja-j?])?\s*$/;
const ANSWER_RE = /^(?:RESPUESTAS?|ANSWERS?)\s*:\s*(.*)$/i;
/** Línea que marca la pregunta como corregida: CORREGIDA, PREGUNTA CORREGIDA, RESPUESTA CORREGIDA, CORREGIDA: SI… */
const CORRECTED_RE = /^(?:(?:PREGUNTA|RESPUESTAS?)\s+)?CORREGID[AO]S?\s*(?::\s*(.*))?$/i;
const isYes = (v: string | undefined) => !v || !/^(no|false|0|pendiente)\b/i.test(v.trim());

type Kind = "single" | "multiple" | "matching";

function kindOf(raw: string): Kind {
  const k = normalizeKey(raw);
  if (k.startsWith("multi") || k.startsWith("vari")) return "multiple";
  if (k.startsWith("empar") || k.startsWith("match") || k.startsWith("rela")) return "matching";
  return "single";
}

const letterIdx = (c: string) => c.toUpperCase().charCodeAt(0) - 65;

function parseBlock(kind: Kind, lines: string[], correctedHead = false): Question {
  const issues: string[] = [];
  let text = "";
  const options: string[] = [];
  const rows: { prompt: string; ans: number | null }[] = [];
  let answerRaw: string | null = null;
  let note = "";
  let corrected = correctedHead;
  let part: "text" | "rows" | "options" = "text";

  for (const l of lines) {
    if (!l) continue;
    const cor = CORRECTED_RE.exec(l);
    if (cor) { corrected = isYes(cor[1]); continue; }
    if (/^NOTA\s*:/i.test(l)) { note = l.replace(/^NOTA\s*:\s*/i, ""); continue; }
    const ans = ANSWER_RE.exec(l);
    if (ans) { answerRaw = ans[1].trim(); continue; }
    if (/^(FILAS|ROWS)\s*:?$/i.test(l)) { part = "rows"; continue; }
    if (/^(OPCIONES|RESPUESTAS DISPONIBLES|OPTIONS)\s*:?$/i.test(l)) { part = "options"; continue; }

    if (part === "rows") {
      const r = ROW_RE.exec(l);
      if (r) {
        rows.push({ prompt: r[2].trim(), ans: r[3] && r[3] !== "?" ? letterIdx(r[3]) : null });
      } else if (rows.length) {
        rows[rows.length - 1].prompt += " " + l; // línea larga partida por el editor
      }
      continue;
    }
    const opt = OPTION_RE.exec(l);
    if (opt && (part === "options" || letterIdx(opt[1]) === options.length)) {
      part = "options";
      options.push(opt[2].trim());
      continue;
    }
    if (part === "options" && options.length) options[options.length - 1] += " " + l;
    else text += (text ? " " : "") + l;
  }

  text = flat(text);
  if (!text) issues.push("Falta el enunciado.");
  if (options.length < 2) issues.push("Tiene menos de 2 opciones.");

  const base = { id: newId(), text, options: options.map(flat) };
  const fin = (q: Omit<Question, "review" | "reviewReason">, extra: string[]): Question => {
    const all = [...issues, ...extra];
    if (note && !all.length && !corrected) all.push(note);
    return {
      ...q,
      corrected: corrected && all.length === 0 ? true : undefined,
      review: all.length > 0,
      reviewReason: all.length ? all.join(" ") : undefined,
    };
  };

  if (kind === "matching") {
    if (!rows.length) issues.push("No tiene filas para emparejar.");
    const extra: string[] = [];
    const matches = rows.map((r) => {
      if (r.ans === null) return null;
      if (r.ans < 0 || r.ans >= options.length) { extra.push("Una fila apunta a una opción que no existe."); return null; }
      return r.ans;
    });
    if (matches.some((m) => m === null)) extra.push("Faltan respuestas en algunas filas.");
    return fin({ ...base, correctIndex: null, kind: "matching", prompts: rows.map((r) => flat(r.prompt)), matches }, extra);
  }

  const tokens = (answerRaw ?? "").split(/[\s,;y&+]+/i).filter(Boolean);
  const valid = tokens.filter((t) => /^[A-Ja-j]$/.test(t)).map(letterIdx);
  const extra: string[] = [];
  if (answerRaw === null) extra.push("No tiene línea RESPUESTA.");
  else if (tokens.length && !tokens.includes("?") && valid.length !== tokens.length) extra.push("La línea RESPUESTA no se entiende.");
  if (valid.some((v) => v >= options.length)) extra.push("La respuesta apunta a una opción que no existe.");
  const good = [...new Set(valid)].filter((v) => v < options.length).sort((a, b) => a - b);

  if (kind === "multiple") {
    if (!good.length) extra.push("Sin respuestas confirmadas.");
    return fin({ ...base, correctIndex: null, kind: "multiple", correctIndexes: good }, extra);
  }
  if (good.length > 1) extra.push("Una pregunta de respuesta única tiene varias respuestas; cámbiala a MULTIPLE.");
  if (!good.length) extra.push("Sin respuesta confirmada.");
  return fin({ ...base, correctIndex: good.length === 1 ? good[0] : null }, extra);
}

/** Lee un TXT compartido y lo convierte al mismo SimulatorData que produce el lector de PDF. */
export function parseSharedTxt(text: string, fallbackName = "Cuestionario compartido"): SimulatorData {
  const lines = text.replace(/^\uFEFF/, "").replace(/\r/g, "").split("\n").map((l) => l.replace(/\s+/g, " ").trim());
  let name = fallbackName;
  const questions: Question[] = [];
  let kind: Kind | null = null;
  let kindCorrected = false;
  let allCorrected = false;
  let buf: string[] = [];

  const flush = () => {
    if (kind) questions.push(parseBlock(kind, buf, kindCorrected || allCorrected));
    buf = [];
  };

  for (const l of lines) {
    const head = BLOCK_RE.exec(l);
    if (head) {
      flush();
      kind = kindOf(head[2]);
      kindCorrected = /corregid/i.test(head[2]);
      continue;
    }
    if (!kind) {
      const m = /^#\s*(?:NOMBRE|NAME)\s*:\s*(.+)$/i.exec(l);
      if (m) name = m[1].trim();
      const c = /^#\s*CORREGID[AO]S?\s*:\s*(.*)$/i.exec(l);
      if (c) allCorrected = isYes(c[1]);
      continue;
    }
    buf.push(l);
  }
  flush();
  // "allCorrected" se lee antes del primer bloque, así que ya quedó aplicado en cada flush.

  if (!questions.length) throw new Error("El TXT no contiene preguntas con el formato del simulador.");
  const toReview = questions.filter(needsReview).length;
  return {
    name,
    questions,
    summary: { blocks: questions.length, unique: questions.length, toReview, duplicates: 0 },
    note: "Cuestionario cargado desde un TXT compartido.",
  };
}


/* --------------------- Mezclar TXT compartido con PDF --------------------- */

const simple = (s: string) => normalizeKey(s).replace(/[^a-z0-9]+/g, " ").trim();

/** Clave para decidir si dos preguntas son la misma (ignora mayúsculas, tildes, signos y espacios). */
function sameQuestionKey(q: Question): string {
  const base = simple(q.text);
  if (isMatching(q)) return `match|${base}|${(q.prompts ?? []).map(simple).sort().join("|")}`;
  return base;
}

/** Una pregunta cuenta como "corregida" solo si su autor la marcó Y quedó con respuesta confirmada. */
const isCorrected = (q: Question) => !!q.corrected && !needsReview(q);

const kindName = (q: Question): Kind => (isMatching(q) ? "matching" : isMultiple(q) ? "multiple" : "single");

/** Índice de la opción de `target` cuyo texto coincide con `text`, o -1. */
const findOption = (target: Question, text: string | undefined): number =>
  text === undefined ? -1 : target.options.findIndex((o) => simple(o) === simple(text));

type Applied =
  | { status: "fixed"; question: Question }
  | { status: "confirmed" }
  | { status: "unmatched"; question: Question };

/**
 * Aplica la respuesta de una pregunta CORREGIDA del TXT (`s`) sobre la pregunta ya existente (`e`,
 * normalmente la del PDF). Se conservan el enunciado y las opciones de `e`; la respuesta correcta se
 * busca por TEXTO de la opción (el orden de las opciones puede ser distinto).
 */
function applyCorrection(e: Question, s: Question): Applied {
  const done = (patch: Partial<Question>): Question => {
    const next: Question = { ...e, ...patch, corrected: true };
    const review = isIncomplete(next) ? e.review : false;
    return { ...next, review, reviewReason: review ? e.reviewReason : undefined };
  };
  const fail = (): Applied => ({
    status: "unmatched",
    question: {
      ...e,
      review: true,
      reviewReason:
        "El TXT corregido indica una respuesta que no coincide con las opciones del PDF. Se conservó la del PDF: revísala.",
    },
  });

  // Distinto tipo (p. ej. el autor la cambió a varias respuestas): se usa la versión corregida completa
  if (kindName(e) !== kindName(s)) return { status: "fixed", question: s };

  if (isMatching(e)) {
    const rows = e.prompts ?? [];
    const sRows = (s.prompts ?? []).map(simple);
    const matches: (number | null)[] = [];
    for (const p of rows) {
      const j = sRows.indexOf(simple(p));
      const idx = j === -1 ? -1 : findOption(e, s.options[s.matches?.[j] ?? -1]);
      if (idx === -1) return fail();
      matches.push(idx);
    }
    const same = !needsReview(e) && (e.matches ?? []).every((m, k) => m === matches[k]);
    return same ? { status: "confirmed" } : { status: "fixed", question: done({ matches }) };
  }

  if (isMultiple(e)) {
    const idxs = correctSet(s).map((k) => findOption(e, s.options[k]));
    if (!idxs.length || idxs.some((k) => k === -1)) return fail();
    const sorted = [...new Set(idxs)].sort((a, b) => a - b);
    const same = !needsReview(e) && correctSet(e).join() === sorted.join();
    return same ? { status: "confirmed" } : { status: "fixed", question: done({ correctIndexes: sorted }) };
  }

  const idx = s.correctIndex === null ? -1 : findOption(e, s.options[s.correctIndex]);
  if (idx === -1) return fail();
  const same = !needsReview(e) && e.correctIndex === idx;
  return same ? { status: "confirmed" } : { status: "fixed", question: done({ correctIndex: idx }) };
}

export interface SharedMergeResult {
  questions: Question[];
  /** Preguntas del TXT que no estaban en el PDF y se agregaron. */
  added: number;
  /** Preguntas del PDF cuya respuesta se corrigió (o completó) con la del TXT corregido. */
  fixed: number;
  /** Preguntas corregidas del TXT cuya respuesta coincide con la del PDF (no cambia nada). */
  confirmed: number;
  /** Preguntas del TXT descartadas por repetirse sin estar marcadas como corregidas. */
  discarded: number;
  /** Corregidas cuya respuesta no se encontró entre las opciones del PDF: quedaron en revisión. */
  unmatched: number;
}

/**
 * Une las preguntas leídas de PDF/texto (`base`, las originales) con las de uno o varios TXT
 * compartidos. Para una pregunta repetida (mismo enunciado):
 *  - se conserva SIEMPRE la del PDF (enunciado y opciones originales);
 *  - si la del TXT no está marcada como CORREGIDA, se descarta;
 *  - si está marcada como CORREGIDA (y con respuesta), su respuesta correcta se aplica sobre la pregunta
 *    del PDF, buscándola por el texto de la opción. Si el PDF ya tenía esa misma respuesta no cambia nada.
 * Las preguntas que solo existen en el TXT se agregan al final tal cual.
 */
export function mergeWithShared(base: Question[], shared: Question[]): SharedMergeResult {
  const questions = [...base];
  const index = new Map<string, number>();
  questions.forEach((q, i) => {
    const k = sameQuestionKey(q);
    if (k && !index.has(k)) index.set(k, i);
  });

  const out: SharedMergeResult = { questions, added: 0, fixed: 0, confirmed: 0, discarded: 0, unmatched: 0 };
  for (const s of shared) {
    const k = sameQuestionKey(s);
    const at = k ? index.get(k) : undefined;
    if (at === undefined) {
      questions.push(s);
      if (k) index.set(k, questions.length - 1);
      out.added++;
      continue;
    }
    if (!isCorrected(s) || isCorrected(questions[at])) {
      out.discarded++;
      continue;
    }
    const r = applyCorrection(questions[at], s);
    if (r.status === "confirmed") out.confirmed++;
    else {
      questions[at] = r.question;
      if (r.status === "fixed") out.fixed++;
      else out.unmatched++;
    }
  }
  return out;
}
