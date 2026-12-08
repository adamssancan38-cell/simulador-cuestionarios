"use client";

import { useState } from "react";
import { IconArrowLeft, IconArrowRight } from "./Icons";
import { btnSecondary, btnSuccess, card } from "./ui";
import type { QuizConfig, QuizMode, QuizOrder } from "@/lib/types";

interface Props {
  total: number;
  onStart: (config: QuizConfig) => void;
  onBack: () => void;
}

const COUNTS: (number | "all")[] = [10, 20, 30, 60, 100, "all"];

export default function SetupScreen({ total, onStart, onBack }: Props) {
  const [mode, setMode] = useState<QuizMode>("practice");
  const [requested, setRequested] = useState<number | "all">("all");
  const [order, setOrder] = useState<QuizOrder>("random");

  const effective = requested === "all" ? total : Math.min(requested, total);
  const tooMany = requested !== "all" && requested > total;

  const option = (active: boolean) =>
    `rounded-lg border p-4 text-left transition ${
      active ? "border-blue-800 bg-blue-50 ring-1 ring-blue-800" : "border-slate-200 bg-white hover:border-slate-300"
    }`;
  const chip = (active: boolean) =>
    `min-h-12 rounded-lg border text-[15px] font-semibold transition ${
      active ? "border-blue-800 bg-blue-800 text-white" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
    }`;

  return (
    <div className="space-y-5">
      <h2 className="text-2xl font-semibold tracking-tight text-slate-900">Configurar la sesión</h2>

      <section className={`${card} space-y-3`}>
        <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Modo</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <button type="button" onClick={() => setMode("practice")} className={option(mode === "practice")} aria-pressed={mode === "practice"}>
            <div className="font-semibold text-slate-900">Práctica</div>
            <p className="mt-1 text-sm text-slate-600">
              Si fallas, puedes volver a intentarlo hasta acertar y navegar entre preguntas. Se registran los intentos
              fallidos.
            </p>
          </button>
          <button type="button" onClick={() => setMode("exam")} className={option(mode === "exam")} aria-pressed={mode === "exam"}>
            <div className="font-semibold text-slate-900">Examen</div>
            <p className="mt-1 text-sm text-slate-600">
              Un solo intento por pregunta y sin retroceso. Si fallas, se muestra la respuesta correcta y se avanza.
            </p>
          </button>
        </div>
      </section>

      <section className={`${card} space-y-3`}>
        <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Cantidad de preguntas</h3>
        <div className="grid grid-cols-3 gap-2">
          {COUNTS.map((c) => (
            <button key={c} type="button" onClick={() => setRequested(c)} aria-pressed={requested === c} className={chip(requested === c)}>
              {c === "all" ? "Todas" : c}
            </button>
          ))}
        </div>
        <p className="text-sm text-slate-600">
          Disponibles: <b>{total}</b> preguntas únicas.
        </p>
        {tooMany && (
          <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm font-medium text-amber-900">
            Solo hay {total} preguntas y pediste {requested}. Se usarán todas las que existen ({total}).
          </p>
        )}
      </section>

      <section className={`${card} space-y-3`}>
        <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Orden</h3>
        <div className="grid grid-cols-2 gap-2">
          {(
            [
              ["original", "Orden original"],
              ["random", "Aleatorio"],
            ] as const
          ).map(([k, label]) => (
            <button key={k} type="button" onClick={() => setOrder(k)} aria-pressed={order === k} className={chip(order === k)}>
              {label}
            </button>
          ))}
        </div>
      </section>

      <div className="grid grid-cols-3 gap-3">
        <button type="button" onClick={onBack} className={btnSecondary}>
          <IconArrowLeft className="size-4" />
          Volver
        </button>
        <button type="button" onClick={() => onStart({ mode, requested, order })} className={`${btnSuccess} col-span-2`}>
          Comenzar ({effective})
          <IconArrowRight className="size-4" />
        </button>
      </div>
    </div>
  );
}
