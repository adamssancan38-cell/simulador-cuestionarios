import type { QuestionResult, QuizConfig, QuizMode, QuizResult, Question } from "./types";

export const APP_NAME = "Simulador de Cuestionarios";

export function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Selecciona las preguntas a practicar. Nunca inventa: si piden más de las que hay, usa todas. */
export function buildQuiz(
  questions: Question[],
  config: QuizConfig
): { list: Question[]; notice: string | null } {
  const available = questions.length;
  let notice: string | null = null;
  let count = available;

  if (config.requested !== "all") {
    if (config.requested > available) {
      notice = `Pediste ${config.requested} preguntas pero solo hay ${available}. Se usarán todas las que existen (${available}).`;
    } else {
      count = config.requested;
    }
  }

  let list: Question[];
  if (config.order === "random") {
    list = shuffle(questions).slice(0, count);
  } else {
    // Orden original: las primeras N del documento
    list = questions.slice(0, count);
  }
  return { list, notice };
}

export function computeResult(
  mode: QuizMode,
  results: QuestionResult[],
  seconds: number
): QuizResult {
  const total = results.length;
  const correct = results.filter((r) => r.firstTry).length;
  const wrong = results.filter((r) => r.attempts.length > 0 && !r.firstTry).length;
  const unanswered = results.filter((r) => r.attempts.length === 0).length;
  const percentage = total ? (correct / total) * 100 : 0;
  return {
    mode,
    results,
    correct,
    wrong,
    unanswered,
    total,
    percentage,
    grade: Math.round((percentage / 10) * 10) / 10,
    seconds,
    finishedAt: Date.now(),
  };
}

export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`;
}

export function modeLabel(mode: QuizMode): string {
  return mode === "practice" ? "Práctica (puede repetir)" : "Examen (sin retroceso)";
}
