"use client";

import { useMemo, useState } from "react";
import { IconAlert, IconArrowLeft, IconArrowRight, IconCheck, IconPlus, IconTrash, IconX } from "./Icons";
import { btnPrimary, btnSecondary, card, input } from "./ui";
import { LETTERS } from "@/lib/text";
import type { Question, SimulatorData } from "@/lib/types";

interface Props {
  data: SimulatorData;
  onChange: (questions: Question[]) => void;
  onContinue: () => void;
  onBack: () => void;
}

const PAGE_SIZE = 20;
const MAX_OPTIONS = 6;

export default function ReviewScreen({ data, onChange, onContinue, onBack }: Props) {
  const [filter, setFilter] = useState<"all" | "review">("all");
  const [page, setPage] = useState(0);
  const { questions, summary } = data;

  const numbered = useMemo(() => questions.map((q, i) => ({ q, n: i + 1 })), [questions]);
  const pending = questions.filter((q) => q.review || q.correctIndex === null).length;
  const shown = filter === "review" ? numbered.filter(({ q }) => q.review || q.correctIndex === null) : numbered;
  const pages = Math.max(1, Math.ceil(shown.length / PAGE_SIZE));
  const safePage = Math.min(page, pages - 1);
  const slice = shown.slice(safePage * PAGE_SIZE, safePage * PAGE_SIZE + PAGE_SIZE);

  const emptyFields = questions.some((q) => !q.text.trim() || q.options.length < 2 || q.options.some((o) => !o.trim()));

  const update = (id: string, patch: Partial<Question>) =>
    onChange(questions.map((q) => (q.id === id ? { ...q, ...patch } : q)));

  const setOption = (q: Question, idx: number, value: string) => {
    update(q.id, { options: q.options.map((o, i) => (i === idx ? value : o)) });
  };

  const removeOption = (q: Question, idx: number) => {
    if (q.options.length <= 2) return;
    const options = q.options.filter((_, i) => i !== idx);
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

  const markAllReviewed = () => onChange(questions.map((q) => (q.correctIndex !== null ? { ...q, review: false } : q)));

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
              setPage(0);
            }}
            className={filterBtn(filter === "all")}
          >
            Todas ({questions.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setFilter("review");
              setPage(0);
            }}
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

      {shown.length === 0 && (
        <p className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-center text-sm font-semibold text-emerald-800">
          No hay preguntas pendientes de revisión.
        </p>
      )}

      <ul className="space-y-3">
        {slice.map(({ q, n }) => {
          const flagged = q.review || q.correctIndex === null;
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
                    {q.reviewReason ?? "Selecciona la respuesta correcta."}
                    {q.correctIndex === null && " Elige la respuesta correcta para continuar."}
                  </span>
                </p>
              )}

              <textarea
                value={q.text}
                onChange={(e) => update(q.id, { text: e.target.value })}
                rows={2}
                aria-label={`Enunciado de la pregunta ${n}`}
                className={`${input} font-medium`}
              />

              <div className="space-y-2">
                {q.options.map((opt, i) => {
                  const isCorrect = q.correctIndex === i;
                  return (
                    <div key={i} className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => update(q.id, { correctIndex: i, review: false })}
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
                {q.options.length < MAX_OPTIONS && (
                  <button type="button" onClick={() => update(q.id, { options: [...q.options, ""] })} className={`${btnSecondary} min-h-10 px-3`}>
                    <IconPlus className="size-4" />
                    Agregar opción
                  </button>
                )}
                {q.review && q.correctIndex !== null && (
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
