import type { ParseResult, ParsedBlock } from "./types";
import { cleanLine, joinText, stripIcons } from "./text";
import { mergeBlocks } from "./merge";
import { parseMoodleBlocks } from "./parseMoodle";

const QUESTION_RE = /^\s*(\d+)\s*[.):\-–]\s*(.*)$/;
const OPTION_RE = /^\s*([A-Fa-f])\s*[.)]\s*(.*)$/;
const PAREN_MARK_RE = /\s*[(\[]\s*respuesta\s*[)\]]\s*/gi;
const TRAIL_MARK_RE = /(?:^|\s)[-–—:]?\s*respuesta\s*$/i;

interface RawBlock {
  num: number | null;
  question: string;
  options: string[];
}

/** Detecta si el texto parece una revisión de Moodle. */
export function looksLikeMoodle(text: string): boolean {
  // En el PDF, "Question N" y "Flag question" suelen quedar en la misma línea.
  const hasQuestions = /^\s*(?:Question|Pregunta)\s+\d+\b/im.test(text);
  const hasMoodleMarks = /(Flag question|Marcar pregunta|Mark\s+[\d.,]+\s+out of|Puntúa|Attempt review)/i.test(text);
  return hasQuestions && hasMoodleMarks;
}

/** Extrae la marca "respuesta" de una opción. */
function extractMark(raw: string): { text: string; marked: boolean } {
  let t = raw;
  let marked = false;
  if (/[(\[]\s*respuesta\s*[)\]]/i.test(t)) {
    marked = true;
    t = t.replace(PAREN_MARK_RE, " ");
  } else {
    const m = TRAIL_MARK_RE.exec(t);
    if (m) {
      const rest = t.slice(0, m.index).trim();
      if (rest) {
        marked = true;
        t = rest;
      }
    }
  }
  return { text: t.replace(/\s+/g, " ").trim(), marked };
}

export function parsePastedBlocks(input: string): ParsedBlock[] {
  const lines = input.replace(/\r/g, "").split("\n");
  const raws: RawBlock[] = [];
  let cur: RawBlock | null = null;
  let lastBlank = false;

  for (const rawLine of lines) {
    const line = cleanLine(stripIcons(rawLine));
    if (!line) {
      lastBlank = true;
      continue;
    }
    const wasBlank = lastBlank;
    lastBlank = false;

    const opt = OPTION_RE.exec(line);
    const optIdx = opt ? opt[1].toUpperCase().charCodeAt(0) - 65 : -1;
    const count = cur ? cur.options.length : 0;
    const acceptsOption =
      opt !== null && ((count === 0 && optIdx === 0) || (count > 0 && optIdx >= count));

    if (acceptsOption && opt) {
      if (!cur) {
        cur = { num: null, question: "", options: [] };
        raws.push(cur);
      }
      cur.options.push(opt[2]);
      continue;
    }

    const q = QUESTION_RE.exec(line);
    if (q) {
      const num = parseInt(q[1], 10);
      const startsNew = !cur || cur.options.length > 0 || (cur.num !== null && num === cur.num + 1);
      if (startsNew) {
        cur = { num, question: q[2], options: [] };
        raws.push(cur);
        continue;
      }
    }

    if (!cur) {
      cur = { num: null, question: line, options: [] };
      raws.push(cur);
      continue;
    }

    if (cur.options.length > 0) {
      if (wasBlank && cur.options.length >= 2) {
        // Pregunta sin numerar tras una línea en blanco.
        cur = { num: null, question: line, options: [] };
        raws.push(cur);
      } else {
        const last = cur.options.length - 1;
        cur.options[last] = joinText(cur.options[last], line);
      }
    } else {
      cur.question = joinText(cur.question, line);
    }
  }

  const out: ParsedBlock[] = [];
  for (const r of raws) {
    // Texto suelto sin número ni opciones (títulos, introducciones): se ignora.
    if (r.num === null && r.options.length === 0) continue;

    const issues: string[] = [];
    const marks = r.options.map(extractMark);
    const marked = marks.map((m, i) => (m.marked ? i : -1)).filter((i) => i >= 0);
    const question = r.question.replace(/\s+/g, " ").trim();
    const options = marks.map((m) => m.text);

    if (!question) issues.push("Falta el enunciado.");
    if (options.length < 2) issues.push("Tiene menos de 2 opciones.");
    if (options.some((o) => !o)) issues.push("Hay una opción vacía.");
    if (marked.length > 1) issues.push("Hay varias opciones marcadas como respuesta.");

    out.push({
      question,
      options,
      answerIndex: marked.length === 1 ? marked[0] : null,
      wrongIndexes: [],
      issues,
    });
  }
  return out;
}

/** Punto de entrada para texto pegado (o extraído de un PDF). */
export function parseQuestionText(input: string, forceMoodle = false): ParseResult {
  const moodleFirst = forceMoodle || looksLikeMoodle(input);
  const first = mergeBlocks(moodleFirst ? parseMoodleBlocks(input) : parsePastedBlocks(input));
  if (first.unique > 0 || forceMoodle) return first;
  // Respaldo: probar el otro formato si el primero no detectó nada.
  return mergeBlocks(moodleFirst ? parsePastedBlocks(input) : parseMoodleBlocks(input));
}
