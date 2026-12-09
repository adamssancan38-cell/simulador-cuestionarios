"use client";

import { APP_NAME, formatDuration, modeLabel } from "./quiz";
import { correctSet, isMatching, isMultiple } from "./questions";
import { LETTERS } from "./text";
import type { QuizResult } from "./types";

/** Las fuentes estándar de PDF solo soportan Latin-1: reemplazamos lo demás. */
function safe(s: string): string {
  return s
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\u2026/g, "...")
    .replace(/[^\u0009\u000A\u0020-\u007E\u00A0-\u00FF]/g, "?");
}

export async function downloadResultPdf(result: QuizResult): Promise<void> {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 15;
  const textW = pageW - margin * 2 - 8;
  let y = margin;

  const ensure = (needed: number) => {
    if (y + needed > pageH - margin) {
      doc.addPage();
      y = margin;
    }
  };

  const drawCheck = (x: number, yy: number) => {
    doc.setDrawColor(22, 163, 74);
    doc.setLineWidth(0.8);
    doc.line(x, yy - 1.5, x + 1.5, yy);
    doc.line(x + 1.5, yy, x + 4, yy - 3.5);
  };
  const drawCross = (x: number, yy: number) => {
    doc.setDrawColor(220, 38, 38);
    doc.setLineWidth(0.8);
    doc.line(x, yy - 3.5, x + 3.5, yy);
    doc.line(x + 3.5, yy - 3.5, x, yy);
  };

  // Encabezado
  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.text(safe(APP_NAME), margin, y + 6);
  y += 14;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.setTextColor(70);
  const date = new Date(result.finishedAt).toLocaleString("es-EC", {
    dateStyle: "long",
    timeStyle: "short",
  });
  doc.text(safe(`Fecha: ${date}`), margin, y);
  y += 5;
  doc.text(safe(`Modo: ${modeLabel(result.mode)}`), margin, y);
  y += 5;
  doc.text(
    safe(
      `Puntaje: ${result.correct} de ${result.total} (${result.percentage.toFixed(1)}%)  |  Nota: ${result.grade.toFixed(1)}/10`
    ),
    margin,
    y
  );
  y += 5;
  doc.text(
    safe(
      `Aciertos: ${result.correct}  |  Errores: ${result.wrong}  |  Sin responder: ${result.unanswered}  |  Tiempo: ${formatDuration(result.seconds)}`
    ),
    margin,
    y
  );
  y += 6;
  doc.setDrawColor(200);
  doc.setLineWidth(0.3);
  doc.line(margin, y, pageW - margin, y);
  y += 7;

  doc.setTextColor(20);
  result.results.forEach((r, i) => {
    const q = r.question;
    const matching = isMatching(q);
    const first = r.attempts[0];
    const answered = isMultiple(q) || isMatching(q) ? r.firstAnswers !== undefined : first !== undefined;
    let userLines: string[];
    let corrLines: string[];
    let wrongAttempts: number;
    if (matching) {
      const rows = q.prompts ?? [];
      const mine = r.firstAnswers;
      userLines = ["Tu respuesta:"].concat(
        rows.flatMap((p, k) => {
          const v = mine?.[k];
          return doc.splitTextToSize(safe(`  ${p}: ${v === undefined || v === null ? "Sin responder" : q.options[v]}`), textW) as string[];
        })
      );
      corrLines = ["Correcta:"].concat(
        rows.flatMap((p, k) => {
          const m = q.matches?.[k];
          return doc.splitTextToSize(safe(`  ${p}: ${m === null || m === undefined ? "-" : q.options[m]}`), textW) as string[];
        })
      );
      wrongAttempts = r.attempts.filter((a) => a === 0).length;
    } else if (isMultiple(q)) {
      const mine = (r.firstAnswers ?? []).filter((v): v is number => v !== null);
      const fmt = (idx: number[]) => idx.map((k) => `${LETTERS[k]}) ${q.options[k]}`).join("; ");
      userLines = doc.splitTextToSize(
        safe(`Tu respuesta: ${r.firstAnswers === undefined || mine.length === 0 ? "Sin responder" : fmt(mine)}`),
        textW
      ) as string[];
      corrLines = doc.splitTextToSize(safe(`Correctas: ${fmt(correctSet(q))}`), textW) as string[];
      wrongAttempts = r.attempts.filter((a) => a === 0).length;
    } else {
      const correctText = q.correctIndex !== null ? q.options[q.correctIndex] : "-";
      const correctLetter = q.correctIndex !== null ? LETTERS[q.correctIndex] : "?";
      const userText = first === undefined ? "Sin responder" : `${LETTERS[first]}) ${q.options[first]}`;
      userLines = doc.splitTextToSize(safe(`Tu respuesta: ${userText}`), textW) as string[];
      corrLines = doc.splitTextToSize(safe(`Correcta: ${correctLetter}) ${correctText}`), textW) as string[];
      wrongAttempts = r.attempts.filter((a) => a !== q.correctIndex).length;
    }

    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    const title = doc.splitTextToSize(safe(`${i + 1}. ${q.text}`), textW) as string[];
    doc.setFont("helvetica", "normal");
    const extra = r.attempts.length > 1 || (result.mode === "practice" && wrongAttempts > 0);
    const lineH = 4.6;
    const needed = (title.length + userLines.length + corrLines.length + (extra ? 1 : 0)) * lineH + 6;
    ensure(needed);

    // Indicador de acierto o error (dibujado en vectores)
    const ok = r.firstTry;
    if (ok) drawCheck(pageW - margin - 5, y);
    else drawCross(pageW - margin - 5, y);

    doc.setFont("helvetica", "bold");
    doc.setTextColor(20);
    doc.text(title, margin, y);
    y += title.length * lineH;

    doc.setFont("helvetica", "normal");
    if (!answered) doc.setTextColor(120);
    else if (ok) doc.setTextColor(22, 120, 60);
    else doc.setTextColor(200, 30, 30);
    doc.text(userLines, margin + 3, y);
    y += userLines.length * lineH;

    doc.setTextColor(22, 120, 60);
    doc.text(corrLines, margin + 3, y);
    y += corrLines.length * lineH;

    if (extra) {
      doc.setTextColor(110);
      doc.text(safe(`Intentos fallidos: ${wrongAttempts}`), margin + 3, y);
      y += lineH;
    }
    doc.setTextColor(20);
    y += 3;
  });

  const stamp = new Date(result.finishedAt).toISOString().slice(0, 10);
  doc.save(`resultado-simulador-${stamp}.pdf`);
}
