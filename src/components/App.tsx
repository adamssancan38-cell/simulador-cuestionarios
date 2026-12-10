"use client";

import { useEffect, useRef, useState } from "react";
import QuizScreen from "./QuizScreen";
import ResultScreen from "./ResultScreen";
import ReviewScreen from "./ReviewScreen";
import SetupScreen from "./SetupScreen";
import UploadScreen from "./UploadScreen";
import { IconLogo } from "./Icons";
import { btnSecondary } from "./ui";
import { APP_NAME, buildQuiz } from "@/lib/quiz";
import { needsReview } from "@/lib/questions";
import { storage } from "@/lib/storage";
import type { Question, QuizConfig, QuizMode, QuizResult, SimulatorData } from "@/lib/types";

type Stage = "upload" | "review" | "setup" | "quiz" | "result";

export default function App() {
  const [stage, setStage] = useState<Stage>("upload");
  const [sim, setSim] = useState<SimulatorData | null>(null);
  const [quizList, setQuizList] = useState<Question[]>([]);
  const [quizMode, setQuizMode] = useState<QuizMode>("practice");
  const [notice, setNotice] = useState<string | null>(null);
  const [quizKey, setQuizKey] = useState(0);
  const [result, setResult] = useState<QuizResult | null>(null);
  const [restored, setRestored] = useState(false);
  const loadedRef = useRef(false);

  // Recuperar el simulador tras una recarga accidental (sessionStorage).
  useEffect(() => {
    storage.loadSimulator().then((data) => {
      if (data && data.questions.length > 0) {
        setSim(data);
        setStage("review");
        setRestored(true);
      }
      loadedRef.current = true;
    });
  }, []);

  useEffect(() => {
    if (sim) void storage.saveSimulator(sim);
  }, [sim]);

  const updateQuestions = (questions: Question[]) => {
    setSim((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        questions,
        summary: { ...prev.summary, unique: questions.length, toReview: questions.filter(needsReview).length },
      };
    });
  };

  const startQuiz = (config: QuizConfig) => {
    if (!sim) return;
    const { list, notice: n } = buildQuiz(sim.questions, config);
    setQuizList(list);
    setQuizMode(config.mode);
    setNotice(n);
    setQuizKey((k) => k + 1);
    setResult(null);
    setStage("quiz");
  };

  const retryFailed = () => {
    if (!result) return;
    const failed = result.results.filter((r) => !r.firstTry).map((r) => r.question);
    if (!failed.length) return;
    setQuizList(failed);
    setNotice(null);
    setQuizKey((k) => k + 1);
    setStage("quiz");
  };

  const reset = async () => {
    if (sim && !window.confirm("Se descartarán las preguntas cargadas. ¿Continuar?")) return;
    await storage.clearSimulator();
    setSim(null);
    setResult(null);
    setRestored(false);
    setStage("upload");
  };

  const steps: [Stage, string][] = [
    ["upload", "Cargar"],
    ["review", "Revisar"],
    ["setup", "Configurar"],
    ["quiz", "Practicar"],
    ["result", "Resultado"],
  ];
  const currentStep = steps.findIndex(([k]) => k === stage);

  return (
    <div className="min-h-dvh">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex w-full max-w-3xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <span className="flex size-9 items-center justify-center rounded-lg bg-blue-800 text-white">
              <IconLogo className="size-5" />
            </span>
            <div>
              <h1 className="text-base font-semibold leading-tight text-slate-900">{APP_NAME}</h1>
              <p className="text-xs text-slate-500">Procesamiento local en tu navegador</p>
            </div>
            <span className="hidden h-8 w-px bg-slate-200 sm:block" aria-hidden="true" />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/unemi-logo.png"
              alt="Universidad Estatal de Milagro (UNEMI)"
              className="size-9 rounded-lg object-cover"
            />
          </div>
          {sim && stage !== "quiz" && (
            <button type="button" onClick={reset} className={`${btnSecondary} min-h-10 px-3 text-sm`}>
              Nuevo archivo
            </button>
          )}
        </div>
        <nav aria-label="Progreso" className="mx-auto hidden w-full max-w-3xl px-4 pb-3 sm:block">
          <ol className="flex items-center gap-2 text-xs font-medium">
            {steps.map(([k, label], i) => (
              <li key={k} className="flex items-center gap-2">
                <span
                  className={`flex size-5 items-center justify-center rounded-full text-[11px] ${
                    i < currentStep
                      ? "bg-blue-800 text-white"
                      : i === currentStep
                        ? "border-2 border-blue-800 text-blue-800"
                        : "border border-slate-300 text-slate-400"
                  }`}
                >
                  {i + 1}
                </span>
                <span className={i === currentStep ? "text-slate-900" : "text-slate-400"}>{label}</span>
                {i < steps.length - 1 && <span className="mx-1 h-px w-6 bg-slate-300" />}
              </li>
            ))}
          </ol>
        </nav>
      </header>

      <main className="mx-auto w-full max-w-3xl px-4 pb-10 pt-5">
      {restored && stage === "review" && (
        <p className="mb-4 rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900">
          Se recuperó el simulador de esta sesión tras la recarga.
        </p>
      )}

      {stage === "upload" && (
        <UploadScreen
          onLoaded={(data) => {
            setSim(data);
            setRestored(false);
            setStage("review");
          }}
        />
      )}

      {stage === "review" && sim && (
        <ReviewScreen
          data={sim}
          onChange={updateQuestions}
          onContinue={() => setStage("setup")}
          onBack={reset}
        />
      )}

      {stage === "setup" && sim && (
        <SetupScreen total={sim.questions.length} onStart={startQuiz} onBack={() => setStage("review")} />
      )}

      {stage === "quiz" && quizList.length > 0 && (
        <QuizScreen
          key={quizKey}
          list={quizList}
          mode={quizMode}
          notice={notice}
          onFinish={(r) => {
            setResult(r);
            setStage("result");
            window.scrollTo({ top: 0 });
          }}
          onExit={() => setStage("setup")}
        />
      )}

      {stage === "result" && result && (
        <ResultScreen
          result={result}
          onRetryFailed={retryFailed}
          onNewQuiz={() => setStage("setup")}
          onReview={() => setStage("review")}
          shareQuestions={sim?.questions}
          shareName={sim?.name}
        />
      )}
      </main>
    </div>
  );
}
