"use client";

import { useRef, useState } from "react";
import { IconFile, IconUpload } from "./Icons";
import { btnPrimary, btnSecondary, card, input } from "./ui";
import { parseQuestionText } from "@/lib/parseText";
import { readPdfFile } from "@/lib/pdfReader";
import { isSharedTxt, mergeWithShared, parseSharedTxt } from "@/lib/txtFormat";
import { SAMPLE_TEXT } from "@/lib/sample";
import { needsReview } from "@/lib/questions";
import type { Question, SimulatorData } from "@/lib/types";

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
      (f) =>
        f.type === "application/pdf" ||
        f.type === "text/plain" ||
        /\.(pdf|txt)$/i.test(f.name)
    );
    if (!pdfs.length) {
      setError("Selecciona un archivo PDF o TXT válido.");
      return;
    }
    setError(null);
    setFiles(pdfs);
  };

  const finish = (name: string, raw: string, note?: string) => {
    // TXT compartido por otra persona (ya corregido, con tipos de pregunta)
    if (isSharedTxt(raw)) {
      try {
        onLoaded(parseSharedTxt(raw, name.replace(/\.txt$/i, "")));
      } catch (e) {
        setError(e instanceof Error ? e.message : "No se pudo leer el TXT compartido.");
      }
      return;
    }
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
      const shared: { name: string; raw: string }[] = [];
      let ocr = 0;
      for (const f of files) {
        if (/\.txt$/i.test(f.name) || f.type === "text/plain") {
          const raw = await f.text();
          // TXT del simulador (ya corregido): se mezcla aparte; el resto de TXT se lee como texto normal
          if (isSharedTxt(raw)) shared.push({ name: f.name, raw });
          else texts.push(raw);
          continue;
        }
        const r = await readPdfFile(f, (message, percent) => setProgress({ message, percent }));
        texts.push(r.text);
        ocr += r.ocrPages;
      }
      const ocrNote =
        ocr > 0 ? `Se usó OCR en ${ocr} página(s) sin texto. Revisa con cuidado las respuestas detectadas.` : undefined;
      const names = files.map((f) => f.name).join(", ");

      if (!shared.length) {
        finish(names, texts.join("\n"), ocrNote);
        return;
      }

      // Un solo TXT compartido y nada más: se carga tal cual
      if (shared.length === 1 && !texts.length) {
        finish(files[0].name, shared[0].raw, ocrNote);
        return;
      }

      // PDF / texto + TXT compartido(s): se unifican
      const sharedQs: Question[] = [];
      for (const s of shared) {
        try {
          sharedQs.push(...parseSharedTxt(s.raw, s.name.replace(/\.txt$/i, "")).questions);
        } catch (e) {
          setError(`${s.name}: ${e instanceof Error ? e.message : "no se pudo leer el TXT compartido."}`);
          return;
        }
      }
      const base = texts.length ? parseQuestionText(texts.join("\n")) : null;
      const merged = mergeWithShared(base?.questions ?? [], sharedQs);
      const blocks = (base?.blocks ?? 0) + sharedQs.length;
      const parts: string[] = [];
      if (texts.length && base && base.unique === 0) parts.push("No se detectaron preguntas en el PDF o texto.");
      const bits = [`${merged.added} nueva(s)`];
      if (merged.fixed) bits.push(`${merged.fixed} corregida(s) con la respuesta del TXT`);
      if (merged.confirmed) bits.push(`${merged.confirmed} ya coincidían con el PDF`);
      if (merged.discarded) bits.push(`${merged.discarded} repetida(s) descartada(s), se conservó la del PDF`);
      if (merged.unmatched) bits.push(`${merged.unmatched} sin poder aplicar (quedaron en revisión)`);
      parts.push(`TXT compartido: ${bits.join(", ")}.`);
      if (ocrNote) parts.push(ocrNote);
      onLoaded({
        name: names,
        questions: merged.questions,
        summary: {
          blocks,
          unique: merged.questions.length,
          toReview: merged.questions.filter(needsReview).length,
          duplicates: blocks - merged.questions.length,
        },
        note: parts.join(" "),
      });
    } catch (e) {
      console.error(e);
      setError("No se pudo leer el archivo. Verifica que no esté dañado o protegido con contraseña.");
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
    ["pdf", "Subir PDF o TXT"],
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
        <p className="mt-3 rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900">
          Por el momento solo soporta los formatos de la UNEMI. Para descargar los PDF, presiona{" "}
          <kbd className="rounded border border-blue-300 bg-white px-1.5 py-0.5 text-xs font-semibold">Ctrl + P</kbd>{" "}
          en el simulador o test; ahí se genera el PDF.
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
            Sube la revisión de intentos de Moodle (PDF) y/o un TXT compartido por otra persona con el cuestionario ya
            corregido. Puedes mezclarlos: las preguntas repetidas se unifican y, si hay diferencias, gana la del PDF,
            salvo que en el TXT esté marcada como <b>CORREGIDA</b>.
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
              {files.length ? files.map((f) => f.name).join(", ") : "Selecciona un PDF o TXT, o arrástralo aquí"}
            </span>
            {files.length > 0 && (
              <span className="text-xs text-slate-500">
                {(files.reduce((a, f) => a + f.size, 0) / 1024 / 1024).toFixed(2)} MB
              </span>
            )}
            <input
              ref={inputRef}
              type="file"
              accept="application/pdf,.pdf,text/plain,.txt"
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
            {busy ? "Procesando…" : "Leer archivo y detectar preguntas"}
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
