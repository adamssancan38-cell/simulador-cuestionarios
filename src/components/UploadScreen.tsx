"use client";

import { useRef, useState } from "react";
import { IconFile, IconUpload } from "./Icons";
import { btnPrimary, btnSecondary, card, input } from "./ui";
import { parseQuestionText } from "@/lib/parseText";
import { readPdfFile } from "@/lib/pdfReader";
import { SAMPLE_TEXT } from "@/lib/sample";
import type { SimulatorData } from "@/lib/types";

interface Props {
  onLoaded: (data: SimulatorData) => void;
}

export default function UploadScreen({ onLoaded }: Props) {
  const [tab, setTab] = useState<"pdf" | "text">("pdf");
  const [files, setFiles] = useState<File[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ message: string; percent: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const addFiles = (list: FileList | File[] | null) => {
    if (!list) return;
    const pdfs = Array.from(list).filter(
      (f) => f.type === "application/pdf" || f.name.toLowerCase().endsWith(".pdf")
    );
    if (!pdfs.length) {
      setError("Selecciona un archivo PDF válido.");
      return;
    }
    setError(null);
    setFiles(pdfs);
  };

  const finish = (name: string, raw: string, note?: string) => {
    const result = parseQuestionText(raw);
    if (result.unique === 0) {
      setError(
        "No se detectó ninguna pregunta. Revisa el formato: cada pregunta debe tener opciones A), B), C)… y la respuesta marcada con (respuesta). Para un PDF de Moodle debe contener “Question N”."
      );
      return;
    }
    const { questions, ...summary } = result;
    onLoaded({ name, questions, summary, note });
  };

  const processPdf = async () => {
    if (!files.length) return;
    setBusy(true);
    setError(null);
    try {
      const texts: string[] = [];
      let ocr = 0;
      for (const f of files) {
        const r = await readPdfFile(f, (message, percent) => setProgress({ message, percent }));
        texts.push(r.text);
        ocr += r.ocrPages;
      }
      const note =
        ocr > 0 ? `Se usó OCR en ${ocr} página(s) sin texto. Revisa con cuidado las respuestas detectadas.` : undefined;
      finish(files.map((f) => f.name).join(", "), texts.join("\n"), note);
    } catch (e) {
      console.error(e);
      setError("No se pudo leer el PDF. Verifica que no esté dañado o protegido con contraseña.");
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  const processText = () => {
    setError(null);
    if (!text.trim()) {
      setError("Pega primero el texto con las preguntas.");
      return;
    }
    finish("Texto pegado", text);
  };

  const tabs = [
    ["pdf", "Subir PDF"],
    ["text", "Pegar texto"],
  ] as const;

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight text-slate-900">Cargar preguntas</h2>
        <p className="mt-1 text-sm text-slate-600">
          Se extraen únicamente las preguntas con sus opciones y la respuesta correcta. Los títulos, encabezados y
          explicaciones del documento se descartan.
        </p>
      </div>

      <div role="tablist" className="grid grid-cols-2 gap-1 rounded-lg bg-slate-200/70 p-1">
        {tabs.map(([k, label]) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={tab === k}
            disabled={busy}
            onClick={() => {
              setTab(k);
              setError(null);
            }}
            className={`min-h-11 rounded-md text-[15px] font-semibold transition ${
              tab === k ? "bg-white text-blue-800 shadow-sm" : "text-slate-600 hover:text-slate-900"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "pdf" ? (
        <section className={`${card} space-y-4`}>
          <p className="text-sm text-slate-600">
            Sube la revisión de intentos de Moodle o un PDF con las preguntas. Puedes seleccionar varios archivos y las
            preguntas repetidas se unifican automáticamente.
          </p>
          <div
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if ((e.key === "Enter" || e.key === " ") && !busy) inputRef.current?.click();
            }}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              addFiles(e.dataTransfer.files);
            }}
            onClick={() => !busy && inputRef.current?.click()}
            className={`flex min-h-40 cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed p-6 text-center transition ${
              dragging ? "border-blue-700 bg-blue-50" : "border-slate-300 bg-slate-50 hover:border-slate-400"
            }`}
          >
            {files.length ? <IconFile className="size-8 text-blue-800" /> : <IconUpload className="size-8 text-slate-400" />}
            <span className="font-medium text-slate-800">
              {files.length ? files.map((f) => f.name).join(", ") : "Selecciona un PDF o arrástralo aquí"}
            </span>
            {files.length > 0 && (
              <span className="text-xs text-slate-500">
                {(files.reduce((a, f) => a + f.size, 0) / 1024 / 1024).toFixed(2)} MB
              </span>
            )}
            <input
              ref={inputRef}
              type="file"
              accept="application/pdf,.pdf"
              multiple
              className="hidden"
              onChange={(e) => addFiles(e.target.files)}
            />
          </div>

          {progress && (
            <div className="space-y-2" role="status">
              <p className="text-sm font-medium text-slate-700">{progress.message}</p>
              <div className="h-2 overflow-hidden rounded-full bg-slate-200">
                <div
                  className="h-full rounded-full bg-blue-800 transition-all"
                  style={{ width: `${Math.min(100, progress.percent)}%` }}
                />
              </div>
            </div>
          )}

          <button type="button" onClick={processPdf} disabled={!files.length || busy} className={`${btnPrimary} w-full`}>
            {busy ? "Procesando…" : "Leer PDF y detectar preguntas"}
          </button>
        </section>
      ) : (
        <section className={`${card} space-y-4`}>
          <p className="text-sm text-slate-600">
            Pega tus preguntas y marca la correcta con la palabra <b>(respuesta)</b> junto a la opción. Se aceptan los
            formatos <code className="rounded bg-slate-100 px-1">A)</code>, <code className="rounded bg-slate-100 px-1">A.</code>{" "}
            y <code className="rounded bg-slate-100 px-1">a)</code>, con 3 o 4 opciones.
          </p>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={12}
            placeholder={`1. ¿Pregunta de ejemplo?\nA) Opción uno\nB) Opción dos (respuesta)\nC) Opción tres`}
            className={`${input} font-mono text-sm`}
          />
          <div className="grid gap-2 sm:grid-cols-2">
            <button type="button" onClick={() => setText(SAMPLE_TEXT)} className={btnSecondary}>
              Cargar texto de ejemplo
            </button>
            <button type="button" onClick={processText} className={btnPrimary}>
              Detectar preguntas
            </button>
          </div>
        </section>
      )}

      {error && (
        <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm font-medium text-rose-800">
          {error}
        </div>
      )}
    </div>
  );
}
