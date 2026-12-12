import type { ParsedBlock } from "./types";
import {
  COMPLETE_MARK,
  MATCH_MARK,
  MATCH_SEP,
  CHECK_RE,
  CROSS_RE,
  SELECTED_MARK,
  cleanLine,
  joinText,
  normalizeKey,
  stripIcons,
} from "./text";

const Q_START_RE =
  /^(?:Question|Pregunta)\s+(\d+)\b\s*(?=$|Flag|Remove|Marcar|Quitar|Correct|Incorrect|Partially|Not |Answer|Mark|Puntúa|Se punt|Parcial|Sin |Finalizado|Finished)(.*)$/i;

const OPTION_RE = /^([a-fA-F])\s*[.)]\s*(.*)$/;

/** Fichas del encabezado de cada pregunta (se consumen desde el inicio de la línea). */
const STATUS_RE =
  /^(Correct|Incorrect|Partially correct|Not complete|Not yet answered|Answer saved|Requires grading|Correcta|Incorrecta|Parcialmente correcta|Sin contestar|Respuesta guardada|Finalizado|Finished)\s*(?=Mark\b|Puntúa|Se\s+punt|Flag|Remove|Marcar|Quitar|$)/i;
const MARK_RE = /^(?:Se\s+)?(?:Mark|Puntúa|Puntos?)\s+([\d.,]+)\s+(?:out of|sobre)\s+([\d.,]+)\s*/i;
/** Moodle indica "Select one or more:" en las preguntas de varias respuestas. */
const MULTI_HINT_RE = /^(?:Select one or more(?: of the following)?:?|Seleccione una o m[aá]s(?: opciones)?:?|Seleccione una o varias:?)\s*/i;
const OTHER_HEAD_RES = [
  /^(?:Flag question|Remove flag|Marcar pregunta|Quitar marca)\s*/i,
  /^Marked out of [\d.,]+\s*/i,
  /^Select one:?\s*/i,
  /^Seleccione una:?\s*/i,
  /^Question text\s*/i,
];

const STOP_RE =
  /^(?:Your answer is|Your answer was|Tu respuesta es|The correct answers? (?:is|are)|La respuesta correcta es|Finish review|Finalizar revisi[oó]n|Quiz navigation|Navegaci[oó]n por el cuestionario|Feedback$|Retroalimentaci[oó]n$|Show one page at a time|Time taken|Started on|Completed on|Previous page|Next page|Review attempt|Duraci[oó]n|Duration|Tiempo empleado)/i;
const CORRECT_ANSWER_RE =
  /^(?:The correct answers? (?:is|are):?|La respuesta correcta es:?)\s*(.*)$/i;

const PAGE_NUM_RE = /^\d{1,3}\s*\/\s*\d{1,3}$/;

function isNoise(line: string): boolean {
  return (
    /aulagradob/i.test(line) ||
    /^https?:\/\//i.test(line) ||
    /^SIMULADOR\b/.test(line) ||
    /^\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4},?\s+\d{1,2}:\d{2}/.test(line) ||
    /^\d{1,2}:\d{2}(:\d{2})?\s*([ap]\.?\s?m\.?)?$/i.test(line)
  );
}

interface Opt {
  text: string;
  check: boolean;
  cross: boolean;
  selected: boolean;
}

interface Raw {
  question: string;
  options: Opt[];
  status: "correct" | "incorrect" | "partial" | "unknown";
  mark: number | null;
  maxMark: number | null;
  correctText: string;
  /** El bloque dice "Select one or more": la pregunta admite varias respuestas. */
  multiHint: boolean;
  matchRows: { prompt: string; answer: string; check: boolean; cross: boolean }[];
}

function num(s: string): number {
  return parseFloat(s.replace(",", "."));
}

function consumeHead(input: string, raw: Raw): string {
  let line = input;
  let changed = true;
  while (changed && line) {
    changed = false;
    let m = STATUS_RE.exec(line);
    if (m) {
      const s = m[1].toLowerCase();
      if (s.startsWith("incorrect")) raw.status = "incorrect";
      else if (s.startsWith("partial") || s.startsWith("parcial")) raw.status = "partial";
      else if (s.startsWith("correct")) raw.status = "correct";
      line = line.slice(m[0].length);
      changed = true;
      continue;
    }
    m = MARK_RE.exec(line);
    if (m) {
      raw.mark = num(m[1]);
      raw.maxMark = num(m[2]);
      line = line.slice(m[0].length);
      changed = true;
      continue;
    }
    const mh = MULTI_HINT_RE.exec(line);
    if (mh) {
      raw.multiHint = true;
      line = line.slice(mh[0].length);
      changed = true;
      continue;
    }
    for (const re of OTHER_HEAD_RES) {
      const mm = re.exec(line);
      if (mm) {
        line = line.slice(mm[0].length);
        changed = true;
        break;
      }
    }
  }
  return line.trim();
}

function matchOptionByText(options: string[], text: string): number {
  const key = normalizeKey(text);
  if (!key) return -1;
  const keys = options.map(normalizeKey);
  const exact = keys.indexOf(key);
  if (exact !== -1) return exact;
  let best = -1;
  let bestLen = 0;
  keys.forEach((k, i) => {
    if (k.length < 2) return;
    if ((key.includes(k) || k.includes(key)) && k.length > bestLen) {
      best = i;
      bestLen = k.length;
    }
  });
  return best;
}

function parseRawBlocks(text: string): Raw[] {
  const lines = text.replace(/\r/g, "").split("\n");
  const blocks: Raw[] = [];
  let cur: Raw | null = null;
  let state: "head" | "question" | "options" | "explanation" | "stopped" | "correct" = "head";
  let optionsClosed = false;
  let pendingIcons = { check: false, cross: false, selected: false };

  const push = (raw: string) => {
    if (!cur) return;
    const line = cleanLine(raw);
    if (!line) return;

    // Fila de una pregunta de emparejar (texto de la fila ‖ respuesta elegida)
    if (line.includes(MATCH_MARK) && state !== "stopped" && state !== "correct") {
      const parts = cleanLine(stripIcons(line)).split(MATCH_SEP);
      cur.matchRows.push({
        prompt: cleanLine(parts[0] ?? ""),
        answer: cleanLine(parts.slice(1).join(" ")),
        check: CHECK_RE.test(line),
        cross: CROSS_RE.test(line),
      });
      if (state === "head") state = "question";
      return;
    }

    const hasCheck = CHECK_RE.test(line);
    const hasCross = CROSS_RE.test(line);
    const hasSel = line.includes(SELECTED_MARK);
    const isComplete = line.includes(COMPLETE_MARK);
    let t = cleanLine(stripIcons(line));

    const lastOpt = cur.options[cur.options.length - 1];

    // Ruido de encabezados/pies de página repetidos
    if (t && state !== "head") {
      const pageNum = PAGE_NUM_RE.test(t);
      const optionAwaitingText = state === "options" && lastOpt && lastOpt.text === "";
      if (isNoise(t) || (pageNum && !optionAwaitingText)) return;
    } else if (t && isNoise(t)) {
      return;
    }

    // Línea con solo íconos
    if (!t) {
      if (state === "options" && lastOpt) {
        lastOpt.check ||= hasCheck;
        lastOpt.cross ||= hasCross;
        lastOpt.selected ||= hasSel;
      } else {
        pendingIcons = {
          check: pendingIcons.check || hasCheck,
          cross: pendingIcons.cross || hasCross,
          selected: pendingIcons.selected || hasSel,
        };
      }
      return;
    }

    if (state === "head" || state === "question") {
      const rest = consumeHead(t, cur);
      if (state === "head") {
        if (!rest) return;
        t = rest;
        state = "question";
      } else if (!rest) {
        return;
      }
    }

    if (state === "correct") {
      if (STOP_RE.test(t)) {
        state = "stopped";
        return;
      }
      cur.correctText = joinText(cur.correctText, t);
      return;
    }
    if (state === "stopped") return;

    // Respuesta correcta indicada por Moodle
    const ca = CORRECT_ANSWER_RE.exec(t);
    if (ca) {
      cur.correctText = ca[1];
      state = "correct";
      return;
    }
    if (STOP_RE.test(t)) {
      state = "stopped";
      return;
    }

    // Opción a., b., c., d.
    const opt = OPTION_RE.exec(t);
    if (opt) {
      const idx = opt[1].toLowerCase().charCodeAt(0) - 97;
      if (idx === cur.options.length) {
        cur.options.push({
          text: opt[2].trim(),
          check: hasCheck || pendingIcons.check,
          cross: hasCross || pendingIcons.cross,
          selected: hasSel || pendingIcons.selected,
        });
        pendingIcons = { check: false, cross: false, selected: false };
        state = "options";
        optionsClosed = isComplete;
        return;
      }
    }

    // Después de la última opción reunida por posición, lo que sigue es la
    // explicación de Moodle: no forma parte de ninguna opción.
    if (state === "options" && optionsClosed) {
      state = "explanation";
      return;
    }
    if (state === "explanation") return;

    if (state === "options") {
      const last = cur.options[cur.options.length - 1];
      last.text = joinText(last.text, t);
      last.check ||= hasCheck;
      last.cross ||= hasCross;
      last.selected ||= hasSel;
    } else {
      cur.question = joinText(cur.question, t);
      if (hasCheck || hasCross) pendingIcons = { ...pendingIcons, check: pendingIcons.check || hasCheck, cross: pendingIcons.cross || hasCross };
    }
  };

  for (const rawLine of lines) {
    const line = cleanLine(rawLine);
    const m = Q_START_RE.exec(stripIcons(line));
    if (m) {
      cur = {
        question: "",
        options: [],
        status: "unknown",
        mark: null,
        maxMark: null,
        correctText: "",
        multiHint: false,
        matchRows: [],
      };
      blocks.push(cur);
      state = "head";
      optionsClosed = false;
      pendingIcons = { check: false, cross: false, selected: false };
      if (m[2]) push(m[2]);
      continue;
    }
    push(rawLine);
  }
  return blocks;
}

/** Convierte el texto de una revisión de Moodle en bloques de pregunta. */
export function parseMoodleBlocks(text: string): ParsedBlock[] {
  const raws = parseRawBlocks(text);
  return raws.map((r): ParsedBlock => {
    const issues: string[] = [];
    const question = r.question.replace(/\s+/g, " ").trim();

    if (r.matchRows.length >= 2) {
      const full = r.maxMark !== null && r.maxMark > 0 && r.mark !== null && r.mark >= r.maxMark - 1e-9;
      const allRight = r.status === "correct" || full;
      const rows = r.matchRows.map((m) => ({
        prompt: m.prompt,
        answer: m.answer,
        state: (m.check ? "correct" : m.cross ? "wrong" : allRight ? "correct" : "unknown") as "correct" | "wrong" | "unknown",
      }));
      if (!question) issues.push("Falta el enunciado.");
      if (rows.some((m) => !m.prompt || !m.answer)) issues.push("Hay una fila con texto o respuesta vacíos.");
      return { question, options: [], answerIndex: null, wrongIndexes: [], issues, matching: { rows } };
    }
    const options = r.options.map((o) => o.text.replace(/\s+/g, " ").trim());

    if (!question) issues.push("Falta el enunciado.");
    if (options.length < 2) issues.push("Tiene menos de 2 opciones.");
    if (options.some((o) => !o)) issues.push("Hay una opción vacía.");

    const mark = r.mark;
    const full = r.maxMark !== null && r.maxMark > 0 && mark !== null && mark >= r.maxMark - 1e-9;
    const isCorrect = r.status === "correct" || full;
    const isIncorrect = r.status === "incorrect" || (mark !== null && mark === 0);

    const checks = r.options.map((o, i) => (o.check ? i : -1)).filter((i) => i >= 0);
    const selected = r.options.map((o, i) => (o.selected ? i : -1)).filter((i) => i >= 0);
    const crosses = r.options.map((o, i) => (o.cross ? i : -1)).filter((i) => i >= 0);

    // Varias respuestas: "Select one or more" o más de una palomita verde en el mismo intento.
    // Aquí la X roja siempre marca una opción incorrecta y, si el intento tiene nota completa,
    // sus palomitas son EXACTAMENTE el conjunto de respuestas correctas.
    // Una nota parcial (p. ej. 0.50) con una palomita también indica varias respuestas: la
    // respuesta marcada es correcta, pero faltan otras que ese intento no eligió.
    const isPartial = r.status === "partial" || (mark !== null && r.maxMark !== null && mark > 0 && mark < r.maxMark - 1e-9);
    if (r.multiHint || checks.length > 1 || (isPartial && checks.length >= 1)) {
      const checkIndexes = checks.length ? checks : isCorrect && !isIncorrect ? selected : [];
      return {
        question,
        options,
        answerIndex: null,
        wrongIndexes: crosses.filter((i) => !checkIndexes.includes(i)),
        issues,
        multi: {
          checkIndexes,
          full: isCorrect && !isIncorrect && !isPartial && checkIndexes.length > 0,
          partial: isPartial,
        },
      };
    }

    let answerIndex: number | null = null;
    // 1) Palomita verde
    if (checks.length === 1) answerIndex = checks[0];
    else if (checks.length > 1) issues.push("Hay varias palomitas verdes en la misma pregunta.");
    // 2) Correcta sin palomita: la opción marcada por el usuario
    else if (isCorrect && !isIncorrect && selected.length === 1) answerIndex = selected[0];

    // 4) "The correct answer is: ..." para completar o confirmar
    if (r.correctText) {
      const idx = matchOptionByText(options, r.correctText);
      if (idx !== -1) {
        if (answerIndex === null) answerIndex = idx;
        else if (answerIndex !== idx) {
          issues.push('La palomita no coincide con "The correct answer is".');
        }
      }
    }

    // 3) Incorrecta: la X roja es una opción INCORRECTA
    const wrongIndexes: number[] = [];
    if (isIncorrect || (!isCorrect && crosses.length)) {
      const w = crosses.length ? crosses : selected;
      w.forEach((i) => {
        if (i !== answerIndex) wrongIndexes.push(i);
      });
    }

    return { question, options, answerIndex, wrongIndexes, issues };
  });
}
