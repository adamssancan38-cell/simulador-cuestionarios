import type { Question, SimulatorData } from "./types";
import { isMatching, isMultiple, correctSet, needsReview } from "./questions";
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

type Kind = "single" | "multiple" | "matching";

function kindOf(raw: string): Kind {
  const k = normalizeKey(raw);
  if (k.startsWith("multi") || k.startsWith("vari")) return "multiple";
  if (k.startsWith("empar") || k.startsWith("match") || k.startsWith("rela")) return "matching";
  return "single";
}

const letterIdx = (c: string) => c.toUpperCase().charCodeAt(0) - 65;

function parseBlock(kind: Kind, lines: string[]): Question {
  const issues: string[] = [];
  let text = "";
  const options: string[] = [];
  const rows: { prompt: string; ans: number | null }[] = [];
  let answerRaw: string | null = null;
  let note = "";
  let part: "text" | "rows" | "options" = "text";

  for (const l of lines) {
    if (!l) continue;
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
    if (note && !all.length) all.push(note);
    return { ...q, review: all.length > 0, reviewReason: all.length ? all.join(" ") : undefined };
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
  let buf: string[] = [];

  const flush = () => {
    if (kind) questions.push(parseBlock(kind, buf));
    buf = [];
  };

  for (const l of lines) {
    const head = BLOCK_RE.exec(l);
    if (head) {
      flush();
      kind = kindOf(head[2]);
      continue;
    }
    if (!kind) {
      const m = /^#\s*(?:NOMBRE|NAME)\s*:\s*(.+)$/i.exec(l);
      if (m) name = m[1].trim();
      continue;
    }
    buf.push(l);
  }
  flush();

  if (!questions.length) throw new Error("El TXT no contiene preguntas con el formato del simulador.");
  const toReview = questions.filter(needsReview).length;
  return {
    name,
    questions,
    summary: { blocks: questions.length, unique: questions.length, toReview, duplicates: 0 },
    note: "Cuestionario cargado desde un TXT compartido.",
  };
}
