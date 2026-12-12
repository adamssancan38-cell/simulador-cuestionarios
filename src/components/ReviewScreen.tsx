"use client";

import { useMemo, useState } from "react";
import { IconAlert, IconArrowLeft, IconArrowRight, IconCheck, IconPlus, IconTrash, IconX } from "./Icons";
import { btnPrimary, btnSecondary, card, input } from "./ui";
import { correctSet, isIncomplete, isMatching, isMultiple, needsReview } from "@/lib/questions";
import { LETTERS, normalizeKey } from "@/lib/text";
import type { Question, QuestionKind, SimulatorData } from "@/lib/types";

interface Props {
  data: SimulatorData;
  onChange: (questions: Question[]) => void;
  onContinue: () => void;
  onBack: () => void;
}

/** Firma de la respuesta por TEXTO de las opciones (no cambia si solo se reordenan o se quitan otras opciones). */
function answerSig(q: Question): string {
  const opt = (i: number | null | undefined) => (i === null || i === undefined ? "?" : normalizeKey(q.options[i] ?? ""));
  if (isMatching(q)) return (q.prompts ?? []).map((p, i) => `${normalizeKey(p)}=${opt(q.matches?.[i])}`).join("|");
  if (isMultiple(q)) return correctSet(q).map(opt).sort().join("|");
  return opt(q.correctIndex);
}

/**
 * Marca como CORREGIDA (para el TXT que se comparte) toda pregunta que el usuario resolvió desde
 * "Por revisar" o cuya respuesta correcta cambió.
 */
function withCorrection(prev: Question, next: Question): Question {
  if (next.corrected || needsReview(next)) return next;
  return needsReview(prev) || answerSig(prev) !== answerSig(next) ? { ...next, corrected: true } : next;
}

const PAGE_SIZE = 20;
const MAX_OPTIONS = 6;
const MAX_MATCH_OPTIONS = 10;
const MAX_ROWS = 10;

export default function ReviewScreen({ data, onChange, onContinue, onBack }: Props) {
  const [filter, setFilter] = useState<"all" | "review">("all");
  const [page, setPage] = useState(0);
  // Ids que se muestran en "Por revisar": se fijan al entrar al filtro para que una pregunta
  // no desaparezca de la pantalla justo cuando marcas su respuesta correcta.
  const [frozen, setFrozen] = useState<string[] | null>(null);
  const { questions, summary } = data;

  const numbered = useMemo(() => questions.map((q, i) => ({ q, n: i + 1 })), [questions]);
  const pending = questions.filter(needsReview).length;
  const shown =
    filter === "review"
      ? numbered.filter(({ q }) => (frozen ? frozen.includes(q.id) : needsReview(q)))
      : numbered;
  const resolvedInList = filter === "review" && shown.some(({ q }) => !needsReview(q));
  const pages = Math.max(1, Math.ceil(shown.length / PAGE_SIZE));
  const safePage = Math.min(page, pages - 1);
  const slice = shown.slice(safePage * PAGE_SIZE, safePage * PAGE_SIZE + PAGE_SIZE);

  const emptyFields = questions.some(isIncomplete);

  const update = (id: string, patch: Partial<Question>) =>
    onChange(questions.map((q) => (q.id === id ? withCorrection(q, { ...q, ...patch }) : q)));

  const setOption = (q: Question, idx: number, value: string) => {
    update(q.id, { options: q.options.map((o, i) => (i === idx ? value : o)) });
  };

  const kindOf = (q: Question): QuestionKind => (isMatching(q) ? "matching" : isMultiple(q) ? "multiple" : "single");

  const setKind = (q: Question, kind: QuestionKind) => {
    const current = kindOf(q);
    if (current === kind) return;
    if (kind === "matching") {
      const options = q.options.length >= 2 ? q.options : [...q.options, ...Array<string>(2 - q.options.length).fill("")];
      update(q.id, {
        kind: "matching",
        options,
        prompts: q.prompts ?? ["", "", ""],
        matches: q.matches ?? [null, null, null],
        correctIndex: null,
        correctIndexes: undefined,
        review: false,
        reviewReason: undefined,
      });
    } else if (kind === "multiple") {
      const initial = current === "single" && q.correctIndex !== null ? [q.correctIndex] : [];
      update(q.id, {
        kind: "multiple",
        prompts: undefined,
        matches: undefined,
        correctIndex: null,
        correctIndexes: initial,
        review: initial.length === 0 ? true : q.review,
        reviewReason: undefined,
      });
    } else {
      const set = correctSet(q);
      const only = current === "multiple" && set.length === 1 ? set[0] : null;
      update(q.id, {
        kind: "single",
        prompts: undefined,
        matches: undefined,
        correctIndexes: undefined,
        correctIndex: only,
        review: only === null ? true : q.review,
        reviewReason: undefined,
      });
    }
  };

  /** Varias respuestas: agrega o quita una opción del conjunto de correctas. */
  const toggleCorrect = (q: Question, idx: number) => {
    const set = new Set(correctSet(q));
    if (set.has(idx)) set.delete(idx);
    else set.add(idx);
    update(q.id, { correctIndexes: [...set].sort((a, b) => a - b), review: false });
  };

  const setPrompt = (q: Question, r: number, value: string) =>
    update(q.id, { prompts: (q.prompts ?? []).map((p, i) => (i === r ? value : p)) });

  const setMatch = (q: Question, r: number, value: number | null) =>
    update(q.id, { matches: (q.matches ?? []).map((m, i) => (i === r ? value : m)), review: false });

  const addRow = (q: Question) =>
    update(q.id, { prompts: [...(q.prompts ?? []), ""], matches: [...(q.matches ?? []), null] });

  const removeRow = (q: Question, r: number) => {
    if ((q.prompts ?? []).length <= 1) return;
    update(q.id, {
      prompts: (q.prompts ?? []).filter((_, i) => i !== r),
      matches: (q.matches ?? []).filter((_, i) => i !== r),
    });
  };

  const removeOption = (q: Question, idx: number) => {
    if (q.options.length <= 2) return;
    const options = q.options.filter((_, i) => i !== idx);
    if (isMatching(q)) {
      const matches = (q.matches ?? []).map((m) => (m === null || m === idx ? null : m > idx ? m - 1 : m));
      update(q.id, { options, matches });
      return;
    }
    if (isMultiple(q)) {
      const set = correctSet(q);
      const correctIndexes = set.filter((i) => i !== idx).map((i) => (i > idx ? i - 1 : i));
      update(q.id, { options, correctIndexes, review: set.includes(idx) ? true : q.review });
      return;
    }
    let correctIndex = q.correctIndex;
    let review = q.review;
    if (correctIndex === idx) {
      correctIndex = null;
      review = true;
    } else if (correctIndex !== null && correctIndex > idx) {
      correctIndex -= 1;
    }
    update(q.id, { options, correctIndex, review });
  };

  const markAllReviewed = () =>
    onChange(
      questions.map((q) => withCorrection(q, needsReview({ ...q, review: false }) ? q : { ...q, review: false }))
    );

  const openReview = () => {
    setFilter("review");
    setFrozen(questions.filter(needsReview).map((q) => q.id));
    setPage(0);
  };

  const filterBtn = (active: boolean) =>
    `min-h-10 rounded-md px-3 text-sm font-semibold transition ${
      active ? "bg-white text-blue-800 shadow-sm" : "text-slate-600 hover:text-slate-900"
    }`;

  const summaryItems: [string, number][] = [
    ["Bloques leídos", summary.blocks],
    ["Preguntas únicas", summary.unique],
    ["Repetidas descartadas", summary.duplicates],
    ["Para revisar", summary.toReview],
  ];

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight text-slate-900">Revisar preguntas</h2>
        <p className="mt-1 text-xs text-slate-500">Origen: {data.name}</p>
      </div>

      <section className={`${card} space-y-4`}>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4" data-testid="summary">
          {summaryItems.map(([label, value]) => (
            <div key={label} className="rounded-lg bg-slate-50 p-3">
              <div className="text-xs font-medium text-slate-500">{label}</div>
              <div className="mt-0.5 text-2xl font-semibold text-slate-900">{value}</div>
            </div>
          ))}
        </div>
        <span className="sr-only">
          {summary.blocks} bloques leídos, {summary.unique} preguntas únicas, {summary.toReview} para revisar
        </span>
        {data.note && <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">{data.note}</p>}
        <p className="text-sm text-slate-600">
          Puedes editar enunciados, opciones y la respuesta correcta (selecciona la letra). Las preguntas resaltadas
          necesitan tu confirmación.
        </p>
      </section>

      <div className="sticky top-0 z-10 -mx-4 flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-50/95 px-4 py-2 backdrop-blur">
        <div className="flex gap-1 rounded-lg bg-slate-200/70 p-1">
          <button
            type="button"
            onClick={() => {
              setFilter("all");
              setFrozen(null);
              setPage(0);
            }}
            className={filterBtn(filter === "all")}
          >
            Todas ({questions.length})
          </button>
          <button
            type="button"
            onClick={openReview}
            className={filterBtn(filter === "review")}
          >
            Por revisar ({pending})
          </button>
        </div>
        {pending > 0 && (
          <button type="button" onClick={markAllReviewed} className={`${btnSecondary} min-h-10 px-3`}>
            Aceptar las que ya tienen respuesta
          </button>
        )}
      </div>

      {resolvedInList && (
        <p className="rounded-lg border border-slate-200 bg-white p-3 text-xs text-slate-600">
          Las preguntas ya resueltas se quedan aquí marcadas como revisadas. Pulsa «Por revisar» para actualizar la lista.
        </p>
      )}

      {shown.length === 0 && (
        <p className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-center text-sm font-semibold text-emerald-800">
          No hay preguntas pendientes de revisión.
        </p>
      )}

      <ul className="space-y-3">
        {slice.map(({ q, n }) => {
          const flagged = needsReview(q);
          const matching = isMatching(q);
          const multiple = isMultiple(q);
          return (
            <li
              key={q.id}
              className={`space-y-3 rounded-xl border bg-white p-4 ${
                flagged ? "border-amber-300 ring-1 ring-amber-200" : "border-slate-200"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="rounded-md bg-slate-900 px-2.5 py-1 text-xs font-semibold text-white">Pregunta {n}</span>
                <button
                  type="button"
                  onClick={() => {
                    if (window.confirm(`¿Eliminar la pregunta ${n}?`)) onChange(questions.filter((x) => x.id !== q.id));
                  }}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-rose-700 hover:bg-rose-50"
                >
                  <IconTrash className="size-4" />
                  Eliminar
                </button>
              </div>

              {flagged && (
                <p className="flex items-start gap-2 rounded-lg bg-amber-50 p-2.5 text-sm font-medium text-amber-900">
                  <IconAlert className="mt-0.5 size-4 shrink-0" />
                  <span>
                    {q.reviewReason ??
                      (matching
                        ? "Elige la respuesta correcta de cada fila."
                        : multiple
                          ? "Marca todas las respuestas correctas."
                          : "Selecciona la respuesta correcta.")}
                    {!matching && !multiple && q.correctIndex === null && " Elige la respuesta correcta para continuar."}
                    {multiple && correctSet(q).length === 0 && " Marca al menos una respuesta correcta para continuar."}
                  </span>
                </p>
              )}

              <div className="space-y-1.5">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Tipo de pregunta</p>
                <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-200/70 p-1" role="group" aria-label={`Tipo de la pregunta ${n}`}>
                  {(
                    [
                      ["single", "Una respuesta"],
                      ["multiple", "Varias respuestas"],
                      ["matching", "Emparejar"],
                    ] as const
                  ).map(([k, label]) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setKind(q, k)}
                      aria-pressed={kindOf(q) === k}
                      className={`min-h-10 rounded-md px-1.5 text-sm font-semibold leading-tight transition ${
                        kindOf(q) === k ? "bg-white text-blue-800 shadow-sm" : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <textarea
                value={q.text}
                onChange={(e) => update(q.id, { text: e.target.value })}
                rows={2}
                aria-label={`Enunciado de la pregunta ${n}`}
                className={`${input} font-medium`}
              />

              {matching && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Filas: escribe el texto y elige su respuesta correcta
                  </p>
                  {(q.prompts ?? []).map((p, r) => {
                    const m = q.matches?.[r] ?? null;
                    return (
                      <div key={r} className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
                        <div className="flex items-center gap-2">
                          <input
                            value={p}
                            onChange={(e) => setPrompt(q, r, e.target.value)}
                            placeholder={`Texto de la fila ${r + 1}`}
                            aria-label={`Texto de la fila ${r + 1} de la pregunta ${n}`}
                            className={`${input} min-h-10`}
                          />
                          <button
                            type="button"
                            onClick={() => removeRow(q, r)}
                            disabled={(q.prompts ?? []).length <= 1}
                            aria-label={`Quitar fila ${r + 1}`}
                            className="flex size-10 shrink-0 items-center justify-center rounded-md text-slate-400 hover:bg-slate-200 hover:text-slate-700 disabled:opacity-30"
                          >
                            <IconX className="size-4" />
                          </button>
                        </div>
                        <div className="flex items-center gap-2">
                          <select
                            value={m === null ? "" : String(m)}
                            onChange={(e) => setMatch(q, r, e.target.value === "" ? null : Number(e.target.value))}
                            aria-label={`Respuesta correcta de la fila ${r + 1} de la pregunta ${n}`}
                            className={`${input} min-h-10 min-w-0 ${m !== null ? "border-emerald-600 bg-emerald-50" : ""}`}
                          >
                            <option value="">Elegir respuesta correcta…</option>
                            {q.options.map((o, i) => (
                              <option key={i} value={i}>
                                {LETTERS[i]}) {o.trim() ? o : "(vacía)"}
                              </option>
                            ))}
                          </select>
                          <span
                            className={`flex size-10 shrink-0 items-center justify-center rounded-md ${
                              m !== null ? "bg-emerald-700 text-white" : "bg-amber-100 text-amber-800"
                            }`}
                            aria-label={m !== null ? "Respuesta definida" : "Falta definir la respuesta"}
                          >
                            {m !== null ? <IconCheck className="size-5" /> : <IconAlert className="size-4" />}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                  <p className="pt-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Respuestas disponibles (lista desplegable)
                  </p>
                </div>
              )}

              {multiple && (
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Toca la letra de cada respuesta correcta (puede ser más de una)
                </p>
              )}
              <div className="space-y-2">
                {q.options.map((opt, i) => {
                  const isCorrect = matching ? false : multiple ? correctSet(q).includes(i) : q.correctIndex === i;
                  return (
                    <div key={i} className="flex items-center gap-2">
                      {matching ? (
                        <span className="flex size-10 shrink-0 items-center justify-center rounded-md border border-slate-300 bg-white text-sm font-semibold text-slate-500">
                          {LETTERS[i]}
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => (multiple ? toggleCorrect(q, i) : update(q.id, { correctIndex: i, review: false }))}
                          aria-label={`Marcar opción ${LETTERS[i]} como correcta`}
                          aria-pressed={isCorrect}
                          className={`flex size-10 shrink-0 items-center justify-center rounded-md border text-sm font-semibold transition ${
                            isCorrect
                              ? "border-emerald-700 bg-emerald-700 text-white"
                              : "border-slate-300 bg-white text-slate-500 hover:border-slate-400"
                          }`}
                        >
                          {isCorrect ? <IconCheck className="size-5" /> : LETTERS[i]}
                        </button>
                      )}
                      <input
                        value={opt}
                        onChange={(e) => setOption(q, i, e.target.value)}
                        aria-label={`Opción ${LETTERS[i]} de la pregunta ${n}`}
                        className={`${input} min-h-10 ${isCorrect ? "border-emerald-600 bg-emerald-50" : ""}`}
                      />
                      <button
                        type="button"
                        onClick={() => removeOption(q, i)}
                        disabled={q.options.length <= 2}
                        aria-label={`Quitar opción ${LETTERS[i]}`}
                        className="flex size-10 shrink-0 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30"
                      >
                        <IconX className="size-4" />
                      </button>
                    </div>
                  );
                })}
              </div>

              <div className="flex flex-wrap gap-2">
                {matching && (q.prompts ?? []).length < MAX_ROWS && (
                  <button type="button" onClick={() => addRow(q)} className={`${btnSecondary} min-h-10 px-3`}>
                    <IconPlus className="size-4" />
                    Agregar fila
                  </button>
                )}
                {q.options.length < (matching ? MAX_MATCH_OPTIONS : MAX_OPTIONS) && (
                  <button type="button" onClick={() => update(q.id, { options: [...q.options, ""] })} className={`${btnSecondary} min-h-10 px-3`}>
                    <IconPlus className="size-4" />
                    {matching ? "Agregar respuesta" : "Agregar opción"}
                  </button>
                )}
                {!flagged && filter === "review" && (
                  <span className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-emerald-50 px-3 text-sm font-semibold text-emerald-800">
                    <IconCheck className="size-4" />
                    Revisada
                  </span>
                )}
                {!matching && q.review && (multiple ? correctSet(q).length > 0 : q.correctIndex !== null) && (
                  <button
                    type="button"
                    onClick={() => update(q.id, { review: false })}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-emerald-700 px-3 text-sm font-semibold text-white hover:bg-emerald-800"
                  >
                    <IconCheck className="size-4" />
                    Marcar como revisada
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      {pages > 1 && (
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            disabled={safePage === 0}
            onClick={() => {
              setPage(safePage - 1);
              window.scrollTo({ top: 0 });
            }}
            className={btnSecondary}
          >
            <IconArrowLeft className="size-4" />
            Anterior
          </button>
          <span className="text-sm font-medium text-slate-600">
            Página {safePage + 1} de {pages}
          </span>
          <button
            type="button"
            disabled={safePage >= pages - 1}
            onClick={() => {
              setPage(safePage + 1);
              window.scrollTo({ top: 0 });
            }}
            className={btnSecondary}
          >
            Siguiente
            <IconArrowRight className="size-4" />
          </button>
        </div>
      )}

      <div className="sticky bottom-0 -mx-4 space-y-2 border-t border-slate-200 bg-slate-50/95 px-4 py-3 backdrop-blur">
        {(pending > 0 || emptyFields || questions.length === 0) && (
          <p className="text-center text-sm font-medium text-amber-800">
            {questions.length === 0
              ? "No quedan preguntas."
              : emptyFields
                ? "Hay enunciados u opciones vacías: complétalos o elimina la pregunta."
                : `Faltan ${pending} pregunta(s) por revisar.`}
          </p>
        )}
        <div className="grid grid-cols-3 gap-3">
          <button type="button" onClick={onBack} className={btnSecondary}>
            <IconArrowLeft className="size-4" />
            Volver
          </button>
          <button
            type="button"
            onClick={onContinue}
            disabled={pending > 0 || emptyFields || questions.length === 0}
            className={`${btnPrimary} col-span-2`}
          >
            Continuar ({questions.length})
            <IconArrowRight className="size-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
