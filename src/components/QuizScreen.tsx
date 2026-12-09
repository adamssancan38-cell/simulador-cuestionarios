"use client";

import { useEffect, useRef, useState } from "react";
import { IconArrowLeft, IconArrowRight, IconCheck, IconX } from "./Icons";
import { btnPrimary, btnSecondary, btnSuccess, input } from "./ui";
import { computeResult } from "@/lib/quiz";
import { correctSet, isMatching, isMultiple, sameSelection } from "@/lib/questions";
import { LETTERS } from "@/lib/text";
import type { Question, QuizMode, QuizResult } from "@/lib/types";

interface Props {
  list: Question[];
  mode: QuizMode;
  notice: string | null;
  onFinish: (result: QuizResult) => void;
  onExit: () => void;
}

type Badge = "letter" | "ok" | "bad" | "sel";
interface OptStyle {
  cls: string;
  badgeCls: string;
  badge: Badge;
}

export default function QuizScreen({ list, mode, notice, onFinish, onExit }: Props) {
  const [index, setIndex] = useState(0);
  const [attempts, setAttempts] = useState<number[][]>(() => list.map(() => []));
  // Emparejar: selección actual por fila y registro de cada comprobación realizada.
  const [picks, setPicks] = useState<(number | null)[][]>(() =>
    list.map((q) => (isMatching(q) ? (q.prompts ?? []).map(() => null) : []))
  );
  const [matchChecks, setMatchChecks] = useState<(number | null)[][][]>(() => list.map(() => []));
  // Varias respuestas: opciones marcadas ahora y registro de cada comprobación realizada.
  const [multiPicks, setMultiPicks] = useState<number[][]>(() => list.map(() => []));
  const [multiChecks, setMultiChecks] = useState<number[][][]>(() => list.map(() => []));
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

  const matchRight = (question: Question, snap: (number | null)[]) =>
    (question.matches ?? []).every((m, r) => m !== null && snap[r] === m);
  const tries = (i: number) =>
    isMatching(list[i]) ? matchChecks[i].length : isMultiple(list[i]) ? multiChecks[i].length : attempts[i].length;
  const isFirstTry = (i: number) =>
    isMatching(list[i])
      ? matchChecks[i].length > 0 && matchRight(list[i], matchChecks[i][0])
      : isMultiple(list[i])
        ? multiChecks[i].length > 0 && sameSelection(list[i], multiChecks[i][0])
        : attempts[i][0] !== undefined && attempts[i][0] === list[i].correctIndex;
  const solved = (i: number) =>
    isMatching(list[i])
      ? matchChecks[i].some((snap) => matchRight(list[i], snap))
      : isMultiple(list[i])
        ? multiChecks[i].some((snap) => sameSelection(list[i], snap))
        : attempts[i].includes(list[i].correctIndex as number);
  const resolved = (i: number) => (mode === "exam" ? tries(i) > 0 : solved(i));

  const hits = list.filter((_, i) => isFirstTry(i)).length;
  const errors = list.filter((_, i) => tries(i) > 0 && !isFirstTry(i)).length;
  const answered = hits + errors;
  const pct = answered ? Math.round((hits / answered) * 100) : 0;
  const resolvedCount = list.filter((_, i) => resolved(i)).length;
  const progress = (resolvedCount / total) * 100;
  const currentResolved = resolved(index);

  const matching = isMatching(q);
  const multiple = isMultiple(q);
  const rightSet = multiple ? correctSet(q) : [];
  const myMultiPicks = multiPicks[index];
  const myMultiChecks = multiChecks[index];
  const lastMulti = myMultiChecks.length > 0 ? myMultiChecks[myMultiChecks.length - 1] : null;
  const locked = currentResolved || (mode === "exam" && tries(index) > 0);
  const myChecks = matchChecks[index];
  const lastCheck = myChecks.length > 0 ? myChecks[myChecks.length - 1] : null;
  const myPicks = picks[index];

  const pick = (opt: number) => {
    if (locked) return;
    setAttempts((prev) => prev.map((a, i) => (i === index ? [...a, opt] : a)));
  };

  const toggleMulti = (opt: number) => {
    if (locked) return;
    setMultiPicks((prev) =>
      prev.map((a, i) =>
        i === index ? (a.includes(opt) ? a.filter((v) => v !== opt) : [...a, opt].sort((x, y) => x - y)) : a
      )
    );
  };

  const checkMulti = () => {
    if (locked || myMultiPicks.length === 0) return;
    const snap = [...myMultiPicks];
    setMultiChecks((prev) => prev.map((a, i) => (i === index ? [...a, snap] : a)));
  };

  const selectMatch = (row: number, value: number | null) => {
    if (locked) return;
    setPicks((prev) => prev.map((a, i) => (i === index ? a.map((v, r) => (r === row ? value : v)) : a)));
  };

  const checkMatch = () => {
    if (locked || myPicks.some((v) => v === null)) return;
    const snap = [...myPicks];
    setMatchChecks((prev) => prev.map((a, i) => (i === index ? [...a, snap] : a)));
  };

  /** Estado visual de una fila de emparejar tras comprobar. */
  const rowState = (r: number): "idle" | "ok" | "bad" => {
    if (!lastCheck) return "idle";
    const right = lastCheck[r] === q.matches?.[r];
    if (mode === "exam") return right ? "ok" : "bad";
    if (right && myPicks[r] === lastCheck[r]) return "ok";
    if (myPicks[r] === lastCheck[r]) return "bad";
    return "idle";
  };

  const finish = (force = false) => {
    const pendingCount = list.filter((_, i) => !resolved(i)).length;
    if (!force && pendingCount > 0) {
      const ok = window.confirm(`Aún tienes ${pendingCount} pregunta(s) sin resolver. ¿Finalizar de todos modos?`);
      if (!ok) return;
    }
    const results = list.map((question, i) => ({
      question,
      attempts: isMatching(question)
        ? matchChecks[i].map((snap) => (matchRight(question, snap) ? 1 : 0))
        : isMultiple(question)
          ? multiChecks[i].map((snap) => (sameSelection(question, snap) ? 1 : 0))
          : attempts[i],
      solved: solved(i),
      firstTry: isFirstTry(i),
      firstAnswers: isMatching(question) ? matchChecks[i][0] : isMultiple(question) ? multiChecks[i][0] : undefined,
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

  /** Varias respuestas: estilo de cada opción según el modo y la última comprobación. */
  const multiStyle = (i: number): OptStyle => {
    const picked = myMultiPicks.includes(i);
    const isCorrect = rightSet.includes(i);
    const letter = "bg-slate-100 text-slate-700";
    if (mode === "exam" && lastMulti) {
      if (isCorrect && picked) return { cls: okCls, badgeCls: "bg-emerald-700 text-white", badge: "ok" };
      if (isCorrect) return { cls: `${okCls} border-dashed`, badgeCls: "bg-emerald-700 text-white", badge: "ok" };
      if (picked) return { cls: badCls, badgeCls: "bg-rose-700 text-white", badge: "bad" };
      return { cls: muted, badgeCls: "bg-slate-100 text-slate-400", badge: "letter" };
    }
    // Práctica: solo se califica lo que sigue marcado igual que en la última comprobación
    if (lastMulti && picked && lastMulti.includes(i)) {
      return isCorrect
        ? { cls: okCls, badgeCls: "bg-emerald-700 text-white", badge: "ok" }
        : { cls: badCls, badgeCls: "bg-rose-700 text-white", badge: "bad" };
    }
    if (picked) return { cls: "border-blue-700 bg-blue-50 text-blue-950", badgeCls: "bg-blue-800 text-white", badge: "sel" };
    return { cls: currentResolved ? muted : neutral, badgeCls: letter, badge: "letter" };
  };

  const failedHere = matching
    ? myChecks.filter((snap) => !matchRight(q, snap)).length
    : multiple
      ? myMultiChecks.filter((snap) => !sameSelection(q, snap)).length
      : myAttempts.filter((a) => a !== q.correctIndex).length;
  const lastAllRight = lastMulti !== null && lastMulti.every((v) => rightSet.includes(v));
  const hasTried = tries(index) > 0;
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

        {matching && (
          <div className="space-y-3" role="group" aria-label="Filas para emparejar">
            {(q.prompts ?? []).map((prompt, r) => {
              const st = rowState(r);
              const rowCls = st === "ok" ? okCls : st === "bad" ? badCls : neutral;
              return (
                <div key={r} className={`space-y-2 rounded-lg border p-3 ${rowCls}`}>
                  <div className="flex items-start gap-2">
                    <p className="min-w-0 flex-1 break-words text-[15px] font-semibold">{prompt}</p>
                    {st === "ok" && <IconCheck className="mt-0.5 size-5 shrink-0 text-emerald-700" />}
                    {st === "bad" && <IconX className="mt-0.5 size-5 shrink-0 text-rose-700" />}
                  </div>
                  <select
                    value={myPicks[r] === null ? "" : String(myPicks[r])}
                    onChange={(e) => selectMatch(r, e.target.value === "" ? null : Number(e.target.value))}
                    disabled={locked}
                    aria-label={`Respuesta para: ${prompt}`}
                    className={`${input} min-h-12 min-w-0 disabled:opacity-80`}
                  >
                    <option value="">Elegir…</option>
                    {q.options.map((o, i) => (
                      <option key={i} value={i}>
                        {o}
                      </option>
                    ))}
                  </select>
                  {mode === "exam" && st === "bad" && q.matches?.[r] !== null && q.matches?.[r] !== undefined && (
                    <p className="text-sm font-medium text-emerald-800">Correcta: {q.options[q.matches[r] as number]}</p>
                  )}
                </div>
              );
            })}
            {!locked && (
              <button
                type="button"
                onClick={checkMatch}
                disabled={myPicks.some((v) => v === null)}
                className={`${btnPrimary} w-full`}
              >
                Comprobar respuestas
              </button>
            )}
          </div>
        )}

        {multiple && (
          <div className="space-y-2.5" role="group" aria-label="Opciones (puede haber más de una correcta)">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Selecciona todas las respuestas correctas</p>
            {q.options.map((opt, i) => {
              const s = multiStyle(i);
              return (
                <button
                  key={i}
                  type="button"
                  onClick={() => toggleMulti(i)}
                  disabled={locked}
                  aria-pressed={myMultiPicks.includes(i)}
                  className={`flex min-h-14 w-full items-center gap-3 rounded-lg border p-3 text-left text-[15px] transition ${s.cls}`}
                >
                  <span className={`flex size-8 shrink-0 items-center justify-center rounded-md text-sm font-semibold ${s.badgeCls}`}>
                    {s.badge === "ok" || s.badge === "sel" ? (
                      <IconCheck className="size-4" />
                    ) : s.badge === "bad" ? (
                      <IconX className="size-4" />
                    ) : (
                      LETTERS[i]
                    )}
                  </span>
                  <span className="min-w-0 flex-1 break-words">{opt}</span>
                </button>
              );
            })}
            {!locked && (
              <button type="button" onClick={checkMulti} disabled={myMultiPicks.length === 0} className={`${btnPrimary} w-full`}>
                Comprobar respuestas
              </button>
            )}
          </div>
        )}

        {!matching && !multiple && (
        <div className="space-y-2.5" role="group" aria-label="Opciones">
          {q.options.map((opt, i) => {
            const s = optionStyle(i);
            const disabled = locked;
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
        )}

        {mode === "practice" && hasTried && !currentResolved && (
          <p role="status" className="flex items-center gap-2 rounded-lg bg-rose-50 p-3 text-sm font-semibold text-rose-800">
            <IconX className="size-4" />
            {matching
              ? "Hay filas incorrectas. Corrígelas y vuelve a comprobar."
              : multiple
                ? lastAllRight
                  ? "Lo que marcaste es correcto, pero faltan respuestas. Agrega las que falten y vuelve a comprobar."
                  : "Hay respuestas incorrectas. Corrígelas y vuelve a comprobar."
                : "Respuesta incorrecta. Inténtalo de nuevo."}
          </p>
        )}
        {mode === "practice" && currentResolved && (
          <p role="status" className="flex items-center gap-2 rounded-lg bg-emerald-50 p-3 text-sm font-semibold text-emerald-800">
            <IconCheck className="size-4" />
            Respuesta correcta
            {failedHere > 0 ? ` (tras ${failedHere} intento${failedHere > 1 ? "s" : ""} fallido${failedHere > 1 ? "s" : ""})` : ""}
          </p>
        )}
        {mode === "exam" && hasTried && (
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
                : matching
                  ? "Respuesta incorrecta. Arriba se muestra la correcta de cada fila fallada."
                  : multiple
                    ? `Respuesta incorrecta. Las correctas eran: ${rightSet.map((k) => `${LETTERS[k]}) ${q.options[k]}`).join("; ")}`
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
