"use client";

import { useEffect, useRef, useState } from "react";
import { IconArrowLeft, IconArrowRight, IconCheck, IconX } from "./Icons";
import { btnPrimary, btnSecondary, btnSuccess } from "./ui";
import { computeResult } from "@/lib/quiz";
import { LETTERS } from "@/lib/text";
import type { Question, QuizMode, QuizResult } from "@/lib/types";

interface Props {
  list: Question[];
  mode: QuizMode;
  notice: string | null;
  onFinish: (result: QuizResult) => void;
  onExit: () => void;
}

type Badge = "letter" | "ok" | "bad";
interface OptStyle {
  cls: string;
  badgeCls: string;
  badge: Badge;
}

export default function QuizScreen({ list, mode, notice, onFinish, onExit }: Props) {
  const [index, setIndex] = useState(0);
  const [attempts, setAttempts] = useState<number[][]>(() => list.map(() => []));
  const startRef = useRef<number>(0);
  useEffect(() => {
    startRef.current = Date.now();
  }, []);
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [index]);

  const total = list.length;
  const q = list[index];
  const myAttempts = attempts[index];
  const isLast = index === total - 1;

  const isFirstTry = (i: number) => attempts[i][0] !== undefined && attempts[i][0] === list[i].correctIndex;
  const solved = (i: number) => attempts[i].includes(list[i].correctIndex as number);
  const resolved = (i: number) => (mode === "exam" ? attempts[i].length > 0 : solved(i));

  const hits = list.filter((_, i) => isFirstTry(i)).length;
  const errors = list.filter((_, i) => attempts[i].length > 0 && !isFirstTry(i)).length;
  const answered = hits + errors;
  const pct = answered ? Math.round((hits / answered) * 100) : 0;
  const resolvedCount = list.filter((_, i) => resolved(i)).length;
  const progress = (resolvedCount / total) * 100;
  const currentResolved = resolved(index);

  const pick = (opt: number) => {
    if (currentResolved) return;
    if (mode === "exam" && myAttempts.length > 0) return;
    setAttempts((prev) => prev.map((a, i) => (i === index ? [...a, opt] : a)));
  };

  const finish = (force = false) => {
    const pendingCount = list.filter((_, i) => !resolved(i)).length;
    if (!force && pendingCount > 0) {
      const ok = window.confirm(`Aún tienes ${pendingCount} pregunta(s) sin resolver. ¿Finalizar de todos modos?`);
      if (!ok) return;
    }
    const results = list.map((question, i) => ({
      question,
      attempts: attempts[i],
      solved: solved(i),
      firstTry: isFirstTry(i),
    }));
    onFinish(computeResult(mode, results, (Date.now() - startRef.current) / 1000));
  };

  const neutral = "border-slate-200 bg-white text-slate-800 hover:border-slate-300 hover:bg-slate-50";
  const muted = "border-slate-200 bg-slate-50 text-slate-400";
  const okCls = "border-emerald-600 bg-emerald-50 text-emerald-950";
  const badCls = "border-rose-500 bg-rose-50 text-rose-950";

  const optionStyle = (i: number): OptStyle => {
    const picked = myAttempts.includes(i);
    const isCorrect = i === q.correctIndex;
    const letter = "bg-slate-100 text-slate-700";
    if (mode === "practice") {
      if (picked && isCorrect) return { cls: okCls, badgeCls: "bg-emerald-700 text-white", badge: "ok" };
      if (picked) return { cls: badCls, badgeCls: "bg-rose-700 text-white", badge: "bad" };
      return { cls: currentResolved ? muted : neutral, badgeCls: letter, badge: "letter" };
    }
    if (myAttempts.length === 0) return { cls: neutral, badgeCls: letter, badge: "letter" };
    if (isCorrect && picked) return { cls: okCls, badgeCls: "bg-emerald-700 text-white", badge: "ok" };
    if (isCorrect) return { cls: `${okCls} border-dashed`, badgeCls: "bg-emerald-700 text-white", badge: "ok" };
    if (picked) return { cls: badCls, badgeCls: "bg-rose-700 text-white", badge: "bad" };
    return { cls: muted, badgeCls: "bg-slate-100 text-slate-400", badge: "letter" };
  };

  const failedHere = myAttempts.filter((a) => a !== q.correctIndex).length;
  const stat = (label: string, value: string | number, tone: string, testId: string) => (
    <div className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-center">
      <div className="text-[11px] font-medium text-slate-500">{label}</div>
      <div className={`text-base font-semibold ${tone}`} data-testid={testId}>
        {value}
      </div>
    </div>
  );

  return (
    <div className="space-y-4">
      <section className="sticky top-0 z-10 -mx-4 space-y-2 border-b border-slate-200 bg-slate-50/95 px-4 py-2 backdrop-blur" aria-label="Puntaje en vivo">
        <div className="grid grid-cols-4 gap-2">
          {stat("Pregunta", `${index + 1}/${total}`, "text-slate-900", "progress-text")}
          {stat("Aciertos", hits, "text-emerald-700", "hits")}
          {stat("Errores", errors, "text-rose-700", "errors")}
          {stat("Porcentaje", `${pct}%`, "text-slate-900", "pct")}
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-slate-200" role="progressbar" aria-valuenow={Math.round(progress)} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-full rounded-full bg-blue-800 transition-all" style={{ width: `${progress}%` }} />
        </div>
      </section>

      {notice && index === 0 && (
        <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm font-medium text-amber-900">
          {notice}
        </p>
      )}

      <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
        <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-slate-500">
          <span>{mode === "practice" ? "Modo práctica" : "Modo examen"}</span>
          {mode === "practice" && failedHere > 0 && <span className="text-rose-700">Intentos fallidos: {failedHere}</span>}
        </div>
        <h2 className="text-lg font-semibold leading-snug text-slate-900 sm:text-xl">{q.text}</h2>

        <div className="space-y-2.5" role="group" aria-label="Opciones">
          {q.options.map((opt, i) => {
            const s = optionStyle(i);
            const disabled = currentResolved || (mode === "exam" && myAttempts.length > 0);
            return (
              <button
                key={i}
                type="button"
                onClick={() => pick(i)}
                disabled={disabled}
                className={`flex min-h-14 w-full items-center gap-3 rounded-lg border p-3 text-left text-[15px] transition ${s.cls}`}
              >
                <span className={`flex size-8 shrink-0 items-center justify-center rounded-md text-sm font-semibold ${s.badgeCls}`}>
                  {s.badge === "ok" ? <IconCheck className="size-4" /> : s.badge === "bad" ? <IconX className="size-4" /> : LETTERS[i]}
                </span>
                <span className="min-w-0 flex-1 break-words">{opt}</span>
              </button>
            );
          })}
        </div>

        {mode === "practice" && myAttempts.length > 0 && !currentResolved && (
          <p role="status" className="flex items-center gap-2 rounded-lg bg-rose-50 p-3 text-sm font-semibold text-rose-800">
            <IconX className="size-4" />
            Respuesta incorrecta. Inténtalo de nuevo.
          </p>
        )}
        {mode === "practice" && currentResolved && (
          <p role="status" className="flex items-center gap-2 rounded-lg bg-emerald-50 p-3 text-sm font-semibold text-emerald-800">
            <IconCheck className="size-4" />
            Respuesta correcta
            {failedHere > 0 ? ` (tras ${failedHere} intento${failedHere > 1 ? "s" : ""} fallido${failedHere > 1 ? "s" : ""})` : ""}
          </p>
        )}
        {mode === "exam" && myAttempts.length > 0 && (
          <p
            role="status"
            className={`flex items-start gap-2 rounded-lg p-3 text-sm font-semibold ${
              isFirstTry(index) ? "bg-emerald-50 text-emerald-800" : "bg-rose-50 text-rose-800"
            }`}
          >
            {isFirstTry(index) ? <IconCheck className="mt-0.5 size-4 shrink-0" /> : <IconX className="mt-0.5 size-4 shrink-0" />}
            <span>
              {isFirstTry(index)
                ? "Respuesta correcta"
                : `Respuesta incorrecta. La correcta era: ${LETTERS[q.correctIndex as number]}) ${q.options[q.correctIndex as number]}`}
            </span>
          </p>
        )}
      </section>

      <div className="grid grid-cols-2 gap-3">
        {mode === "practice" ? (
          <>
            <button type="button" onClick={() => setIndex((i) => Math.max(0, i - 1))} disabled={index === 0} className={btnSecondary}>
              <IconArrowLeft className="size-4" />
              Anterior
            </button>
            {isLast ? (
              <button type="button" onClick={() => finish()} className={btnSuccess}>
                Finalizar
                <IconCheck className="size-4" />
              </button>
            ) : (
              <button type="button" onClick={() => setIndex((i) => Math.min(total - 1, i + 1))} className={btnPrimary}>
                Siguiente
                <IconArrowRight className="size-4" />
              </button>
            )}
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={() => {
                if (window.confirm("¿Abandonar el examen? Se perderá el progreso.")) onExit();
              }}
              className={btnSecondary}
            >
              Abandonar
            </button>
            {isLast ? (
              <button type="button" onClick={() => finish(true)} disabled={!currentResolved} className={btnSuccess}>
                Ver resultados
                <IconCheck className="size-4" />
              </button>
            ) : (
              <button type="button" onClick={() => setIndex((i) => i + 1)} disabled={!currentResolved} className={btnPrimary}>
                Siguiente
                <IconArrowRight className="size-4" />
              </button>
            )}
          </>
        )}
      </div>

      {mode === "practice" && (
        <div className="flex justify-between gap-2 text-sm">
          <button
            type="button"
            onClick={() => {
              if (window.confirm("¿Salir de la práctica? Se perderá el progreso.")) onExit();
            }}
            className="min-h-11 rounded-lg px-3 font-medium text-slate-500 underline underline-offset-2 hover:text-slate-800"
          >
            Salir
          </button>
          {!isLast && (
            <button type="button" onClick={() => finish()} className="min-h-11 rounded-lg px-3 font-medium text-blue-800 underline underline-offset-2">
              Finalizar ahora
            </button>
          )}
        </div>
      )}
    </div>
  );
}
