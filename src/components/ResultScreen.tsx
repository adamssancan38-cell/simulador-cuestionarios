"use client";

import { useState } from "react";
import { IconCheck, IconDownload, IconRefresh, IconX } from "./Icons";
import { btnPrimary, btnSecondary, card } from "./ui";
import { downloadResultPdf } from "@/lib/pdfReport";
import { formatDuration, modeLabel } from "@/lib/quiz";
import { correctSet, isMatching, isMultiple } from "@/lib/questions";
import { LETTERS } from "@/lib/text";
import { downloadTxt } from "@/lib/txtFormat";
import type { Question, QuizResult } from "@/lib/types";

interface Props {
  result: QuizResult;
  onRetryFailed: () => void;
  onNewQuiz: () => void;
  onReview: () => void;
  /** Cuestionario completo (ya corregido) que se comparte en TXT. */
  shareQuestions?: Question[];
  shareName?: string;
}

export default function ResultScreen({ result, onRetryFailed, onNewQuiz, onReview, shareQuestions, shareName }: Props) {
  const [busy, setBusy] = useState(false);
  const [showDetail, setShowDetail] = useState(false);
  const failed = result.results.filter((r) => !r.firstTry);
  const good = result.percentage >= 70;

  const download = async () => {
    setBusy(true);
    try {
      await downloadResultPdf(result);
    } finally {
      setBusy(false);
    }
  };

  const stats: [string, string | number, string][] = [
    ["Aciertos", result.correct, "text-emerald-700"],
    ["Errores", result.wrong, "text-rose-700"],
    ["Sin responder", result.unanswered, "text-slate-600"],
    ["Tiempo empleado", formatDuration(result.seconds), "text-blue-800"],
  ];

  return (
    <div className="space-y-4">
      <section className={`${card} text-center`}>
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{modeLabel(result.mode)}</p>
        <p className={`mt-2 text-6xl font-semibold tracking-tight ${good ? "text-emerald-700" : "text-rose-700"}`} data-testid="grade">
          {result.grade.toFixed(1)}
        </p>
        <p className="text-sm font-medium text-slate-500">sobre 10</p>
        <p className="mt-2 text-xl font-semibold text-slate-900" data-testid="final-pct">
          {result.percentage.toFixed(1)}%
        </p>
      </section>

      <section className="grid grid-cols-2 gap-3">
        {stats.map(([label, value, tone]) => (
          <div key={label} className="rounded-xl border border-slate-200 bg-white p-4 text-center">
            <div className="text-xs font-medium text-slate-500">{label}</div>
            <div className={`mt-1 text-3xl font-semibold ${tone}`}>{value}</div>
          </div>
        ))}
      </section>

      <div className="space-y-3">
        <button type="button" onClick={download} disabled={busy} className={`${btnPrimary} w-full`}>
          <IconDownload className="size-5" />
          {busy ? "Generando PDF…" : "Descargar PDF"}
        </button>
        {shareQuestions && shareQuestions.length > 0 && (
          <button
            type="button"
            onClick={() => downloadTxt(shareName || "Cuestionario", shareQuestions)}
            className={`${btnSecondary} w-full`}
          >
            <IconDownload className="size-5" />
            Compartir cuestionario (TXT)
          </button>
        )}
        <button type="button" onClick={onRetryFailed} disabled={failed.length === 0} className={`${btnSecondary} w-full`}>
          <IconRefresh className="size-5" />
          Repetir solo las falladas ({failed.length})
        </button>
        <div className="grid grid-cols-2 gap-3">
          <button type="button" onClick={onNewQuiz} className={btnSecondary}>
            Nuevo intento
          </button>
          <button type="button" onClick={onReview} className={btnSecondary}>
            Editar preguntas
          </button>
        </div>
      </div>

      <button
        type="button"
        onClick={() => setShowDetail((v) => !v)}
        className="min-h-11 w-full rounded-lg bg-slate-200/70 text-sm font-semibold text-slate-700 hover:bg-slate-200"
      >
        {showDetail ? "Ocultar detalle" : "Ver detalle de cada pregunta"}
      </button>

      {showDetail && (
        <ol className="space-y-3">
          {result.results.map((r, i) => {
            const first = r.attempts[0];
            const q = r.question;
            const matching = isMatching(q);
            const multiple = isMultiple(q);
            const wrongCount =
              matching || multiple ? r.attempts.filter((a) => a === 0).length : r.attempts.filter((a) => a !== q.correctIndex).length;
            const mineMulti = multiple ? ((r.firstAnswers ?? []).filter((v): v is number => v !== null) as number[]) : [];
            const rightMulti = multiple ? correctSet(q) : [];
            const listOpts = (idx: number[]) => idx.map((k) => `${LETTERS[k]}) ${q.options[k]}`).join("; ");
            return (
              <li
                key={q.id}
                className={`rounded-xl border border-slate-200 border-l-4 bg-white p-4 ${r.firstTry ? "border-l-emerald-600" : "border-l-rose-600"}`}
              >
                <p className="flex items-start gap-2 font-semibold text-slate-900">
                  {r.firstTry ? (
                    <IconCheck className="mt-0.5 size-4 shrink-0 text-emerald-700" />
                  ) : (
                    <IconX className="mt-0.5 size-4 shrink-0 text-rose-700" />
                  )}
                  <span>
                    {i + 1}. {q.text}
                  </span>
                </p>
                {matching ? (
                  <ul className="mt-2 space-y-1.5 text-sm">
                    {(q.prompts ?? []).map((prompt, k) => {
                      const mine = r.firstAnswers?.[k];
                      const right = q.matches?.[k];
                      const ok = mine !== undefined && mine !== null && mine === right;
                      return (
                        <li key={k}>
                          <span className="font-medium text-slate-800">{prompt}</span>
                          <br />
                          <span className={mine === undefined || mine === null ? "text-slate-500" : ok ? "text-emerald-800" : "text-rose-800"}>
                            Tu respuesta: {mine === undefined || mine === null ? "Sin responder" : q.options[mine]}
                          </span>
                          {!ok && right !== null && right !== undefined && (
                            <>
                              <br />
                              <span className="text-emerald-800">Correcta: {q.options[right]}</span>
                            </>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                ) : multiple ? (
                  <>
                    <p className={`mt-2 text-sm ${r.firstAnswers === undefined ? "text-slate-500" : r.firstTry ? "text-emerald-800" : "text-rose-800"}`}>
                      Tu respuesta: {r.firstAnswers === undefined || mineMulti.length === 0 ? "Sin responder" : listOpts(mineMulti)}
                    </p>
                    <p className="text-sm text-emerald-800">Correctas: {listOpts(rightMulti)}</p>
                  </>
                ) : (
                  <>
                    <p className={`mt-2 text-sm ${first === undefined ? "text-slate-500" : r.firstTry ? "text-emerald-800" : "text-rose-800"}`}>
                      Tu respuesta: {first === undefined ? "Sin responder" : `${LETTERS[first]}) ${q.options[first]}`}
                    </p>
                    <p className="text-sm text-emerald-800">
                      Correcta: {LETTERS[q.correctIndex as number]}) {q.options[q.correctIndex as number]}
                    </p>
                  </>
                )}
                {result.mode === "practice" && wrongCount > 0 && (
                  <p className="text-xs text-slate-500">Intentos fallidos: {wrongCount}</p>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
