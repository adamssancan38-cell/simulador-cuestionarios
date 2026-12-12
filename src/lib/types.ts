export type QuestionKind = "single" | "matching" | "multiple";

export interface Question {
  id: string;
  text: string;
  /** Opción múltiple: las opciones. Emparejar: la lista de respuestas disponibles. */
  options: string[];
  /** Índice de la opción correcta; null si aún no se resolvió (solo opción múltiple). */
  correctIndex: number | null;
  /** Tipo de pregunta. Si falta, es opción múltiple (una sola respuesta). */
  kind?: QuestionKind;
  /** Varias respuestas: índices de TODAS las opciones correctas (vacío o ausente = sin definir). */
  correctIndexes?: number[];
  /** Emparejar: el texto de cada fila. */
  prompts?: string[];
  /** Emparejar: índice de la respuesta correcta de cada fila (null = sin definir). */
  matches?: (number | null)[];
  /** true si viene de un TXT compartido donde su autor la marcó como CORREGIDA (gana sobre el PDF). */
  corrected?: boolean;
  /** true si necesita revisión manual. */
  review: boolean;
  reviewReason?: string;
}

/** Bloque leído del documento, antes de eliminar duplicados. */
export interface ParsedBlock {
  question: string;
  options: string[];
  answerIndex: number | null;
  /** Índices de opciones que se sabe que son INCORRECTAS (X roja). */
  wrongIndexes: number[];
  /** Problemas estructurales que siempre requieren revisión. */
  issues: string[];
  /** Pregunta de varias respuestas: opciones con palomita, si el intento tuvo nota completa o solo parcial. */
  multi?: { checkIndexes: number[]; full: boolean; partial: boolean };
  /** Pregunta de emparejar: filas con el texto elegido y si Moodle la marcó correcta. */
  matching?: { rows: { prompt: string; answer: string; state: "correct" | "wrong" | "unknown" }[] };
}

export interface ParseResult {
  questions: Question[];
  /** Bloques de pregunta leídos (con repetidos). */
  blocks: number;
  /** Preguntas únicas detectadas. */
  unique: number;
  /** Preguntas marcadas para revisión. */
  toReview: number;
  /** Repetidas descartadas. */
  duplicates: number;
}

export interface SimulatorData {
  name: string;
  questions: Question[];
  summary: Omit<ParseResult, "questions">;
  /** Aviso informativo (p. ej. se usó OCR). */
  note?: string;
}

export type QuizMode = "practice" | "exam";
export type QuizOrder = "original" | "random";

export interface QuizConfig {
  mode: QuizMode;
  /** Cantidad solicitada (número) o "all". */
  requested: number | "all";
  order: QuizOrder;
}

export interface QuestionResult {
  question: Question;
  /** Todas las opciones elegidas, en orden. */
  attempts: number[];
  /** Respondida correctamente (en práctica: acertó en algún momento). */
  solved: boolean;
  /** Acertó al primer intento. */
  firstTry: boolean;
  /** Emparejar: lo que eligió en cada fila en la primera comprobación. */
  firstAnswers?: (number | null)[];
}

export interface QuizResult {
  mode: QuizMode;
  results: QuestionResult[];
  correct: number;
  wrong: number;
  unanswered: number;
  total: number;
  percentage: number;
  /** Nota sobre 10. */
  grade: number;
  seconds: number;
  finishedAt: number;
}
