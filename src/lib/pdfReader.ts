"use client";

import { CHECK_MARK, COMPLETE_MARK, CROSS_MARK, MATCH_MARK, MATCH_SEP, SELECTED_MARK, cleanLine } from "./text";

export type ProgressFn = (message: string, percent: number) => void;

export interface PdfReadResult {
  text: string;
  pages: number;
  ocrPages: number;
}

export interface RawItem {
  str: string;
  transform: number[];
  width: number;
  height: number;
}

const EDGE_ZONE = 0.05; // 5% superior/inferior: encabezados y pies de página
const KEEP_AT_EDGE_RE = /^(?:Question|Pregunta)\s+\d+|^[a-fA-F][.)]\s/i;

const PRIVATE_RE = /[\uE000-\uF8FF]/;
const PRIVATE_G = /[\uE000-\uF8FF]/g;
const LABEL_RE = /^[a-fA-F][.)]$/;
/** Columna donde Moodle dibuja la letra de cada opción (a., b., c., d.). */
const LABEL_X_MIN = 70;
const LABEL_X_MAX = 98;
const OPTION_TEXT_X_MIN = 98;
const MAX_OPTION_DY = 32;

function groupIntoLines(items: RawItem[], pageHeight: number): string[] {
  const valid = items.filter((i) => typeof i.str === "string" && i.str.length > 0);
  const sorted = [...valid].sort((a, b) => {
    const dy = b.transform[5] - a.transform[5];
    return Math.abs(dy) > 0.01 ? dy : a.transform[4] - b.transform[4];
  });

  const groups: { y: number; h: number; items: RawItem[] }[] = [];
  for (const it of sorted) {
    const y = it.transform[5];
    const h = Math.max(it.height || 0, 6);
    const g = groups.find((gr) => Math.abs(gr.y - y) <= Math.max(3, Math.min(gr.h, h) * 0.45));
    if (g) g.items.push(it);
    else groups.push({ y, h, items: [it] });
  }
  groups.sort((a, b) => b.y - a.y);

  const lines: string[] = [];
  for (const g of groups) {
    g.items.sort((a, b) => a.transform[4] - b.transform[4]);
    let text = "";
    let prevEnd: number | null = null;
    for (const it of g.items) {
      const x = it.transform[4];
      if (prevEnd !== null && x - prevEnd > g.h * 0.15 && !text.endsWith(" ") && !it.str.startsWith(" ")) {
        text += " ";
      }
      text += it.str;
      prevEnd = x + (it.width || 0);
    }
    const clean = cleanLine(text);
    if (!clean) continue;
    const inEdge = g.y > pageHeight * (1 - EDGE_ZONE) || g.y < pageHeight * EDGE_ZONE;
    if (inEdge && !KEEP_AT_EDGE_RE.test(clean)) continue;
    lines.push(clean);
  }
  return lines;
}

/**
 * Convierte los fragmentos de una página en líneas de texto.
 *
 * En las revisiones de Moodle cada opción se dibuja con la letra a la izquierda
 * (columna fija), el texto a su derecha (a veces en varias líneas, centrado
 * verticalmente respecto a la letra) y el ícono de palomita/X al final. Para no
 * mezclar esas piezas con el enunciado ni con la explicación, las opciones se
 * reconstruyen por posición y se emiten como una sola línea marcada como completa.
 */
function pageToLines(items: RawItem[], pageHeight: number, selected?: Set<RawItem>): string[] {
  const labels = items
    .filter((i) => LABEL_RE.test(i.str.trim()) && i.transform[4] >= LABEL_X_MIN && i.transform[4] <= LABEL_X_MAX)
    .sort((a, b) => b.transform[5] - a.transform[5]);

  if (labels.length === 0) return groupIntoLines(items, pageHeight);

  const labelSet = new Set(labels);
  const bucket = new Map<RawItem, RawItem[]>(labels.map((l) => [l, []]));
  const rest: RawItem[] = [];

  for (const it of items) {
    if (labelSet.has(it)) continue;
    const isIcon = PRIVATE_RE.test(it.str);
    const x = it.transform[4];
    if (!it.str.trim() && !isIcon) continue;
    // Número de página ("3/13") o URL del pie: no son parte de ninguna opción
    const inEdgeZone = it.transform[5] > pageHeight * (1 - EDGE_ZONE) || it.transform[5] < pageHeight * EDGE_ZONE;
    const isFooter = inEdgeZone && (/^\d{1,3}\s*\/\s*\d{1,3}$/.test(it.str.trim()) || /^https?:\/\//i.test(it.str.trim()));
    if ((x >= OPTION_TEXT_X_MIN || isIcon) && !isFooter) {
      let best: RawItem | null = null;
      let bestDy = Infinity;
      for (const l of labels) {
        const dy = Math.abs(l.transform[5] - it.transform[5]);
        if (dy < bestDy) {
          best = l;
          bestDy = dy;
        }
      }
      if (best && bestDy <= MAX_OPTION_DY) {
        bucket.get(best)!.push(it);
        continue;
      }
    }
    rest.push(it);
  }

  // Opciones reconstruidas, una línea por opción
  const optionLines = labels.map((l) => {
    const parts = bucket.get(l)!;
    const textParts = parts
      .filter((p) => p.str.replace(PRIVATE_G, "").trim())
      .sort((a, b) => b.transform[5] - a.transform[5] || a.transform[4] - b.transform[4]);
    const icons = parts.map((p) => (p.str.match(PRIVATE_G) ?? []).join("")).join("") + (selected?.has(l) ? SELECTED_MARK : "");
    const body = cleanLine(textParts.map((p) => p.str.replace(PRIVATE_G, "")).join(" "));
    return `${COMPLETE_MARK}${icons} ${l.str.trim()} ${body}`.replace(/\s+/g, " ").trim();
  });

  return mergeByPosition(rest, pageHeight, labels, optionLines);
}

/** Separación mínima entre el margen del texto de las filas y la columna de respuestas. */
const MATCH_ANSWER_GAP = 25;
const MATCH_ROW_DY = 4;
/** Separación vertical máxima entre líneas de una misma fila (las filas distan al menos ~25). */
const MATCH_CLUSTER_GAP = 20;
const HEAD_ITEM_RE = /^(?:Question|Pregunta)(?:\s+\d+)?$/i;
const HEADER_TOKEN_RE =
  /^(?:Question|Pregunta)\b|^Flag question|^Remove flag|^Marcar pregunta|^Quitar marca|^Mark\b|^Puntúa|^Se puntúa|^Finalizado|^Marked out of|^(?:Correct|Incorrect|Partially|Not |Answer saved|Requires grading|Correcta|Incorrecta|Parcialmente|Sin contestar)/i;
const MATCH_STOP_RE =
  /^(?:The correct answers?\b|La respuesta correcta|Your answer|Tu respuesta|Finish review|Finalizar revisi|Feedback|Retroalimentaci)/i;

const textOf = (i: RawItem) => i.str.replace(PRIVATE_G, "").trim();

/**
 * Preguntas de emparejar ("Identifique al que corresponda"): a la izquierda va el texto de
 * cada fila y a la derecha la respuesta elegida en la lista desplegable, con su ícono de
 * palomita/X debajo. Cada fila se reúne en un solo fragmento sintético marcado con MATCH_MARK.
 */
function extractMatchingRows(items: RawItem[], pageHeight: number): RawItem[] | null {
  const hasLabels = items.some(
    (i) => LABEL_RE.test(i.str.trim()) && i.transform[4] >= LABEL_X_MIN && i.transform[4] <= LABEL_X_MAX
  );
  if (hasLabels) return null;

  const lo = pageHeight * EDGE_ZONE;
  const hi = pageHeight * (1 - EDGE_ZONE);
  const body = items.filter((i) => i.transform[5] > lo && i.transform[5] < hi);

  const stops = body.filter((i) => MATCH_STOP_RE.test(textOf(i)));
  const stopY = stops.length ? Math.max(...stops.map((i) => i.transform[5])) : -Infinity;
  const usable = body.filter((i) => i.transform[5] > stopY + 1);

  // La columna del texto de las filas empieza en el margen izquierdo del contenido; la de
  // respuestas queda más a la derecha (su posición cambia según el ancho de los textos).
  // Se descarta todo lo que comparta línea con el encabezado ("Question 18", estado, puntaje)
  const headerYs = usable.filter((i) => HEADER_TOKEN_RE.test(textOf(i))).map((i) => i.transform[5]);
  const content = usable.filter(
    (i) => textOf(i) && !headerYs.some((hy) => Math.abs(hy - i.transform[5]) <= MATCH_ROW_DY)
  );
  if (!content.length) return null;
  const leftX = Math.min(...content.map((i) => i.transform[4]));
  const left = content.filter((i) => i.transform[4] < leftX + MATCH_ANSWER_GAP);
  const right = content.filter((i) => i.transform[4] >= leftX + MATCH_ANSWER_GAP);

  // Se agrupan las líneas en bloques (una fila = un bloque; el texto que se ajusta en varias
  // líneas queda junto) y se emparejan en orden: i-ésimo texto de fila con i-ésima respuesta.
  const lineOf = (items: RawItem[]) => {
    const sorted = [...items].sort((a, b) => b.transform[5] - a.transform[5] || a.transform[4] - b.transform[4]);
    const lines: { y: number; items: RawItem[] }[] = [];
    for (const it of sorted) {
      const ln = lines.find((l) => Math.abs(l.y - it.transform[5]) <= MATCH_ROW_DY);
      if (ln) ln.items.push(it);
      else lines.push({ y: it.transform[5], items: [it] });
    }
    return lines;
  };
  type Cluster = { top: number; bottom: number; items: RawItem[] };
  const cluster = (items: RawItem[]): Cluster[] => {
    const out: Cluster[] = [];
    for (const ln of lineOf(items)) {
      const last = out[out.length - 1];
      if (last && last.bottom - ln.y <= MATCH_CLUSTER_GAP) {
        last.items.push(...ln.items);
        last.bottom = ln.y;
      } else out.push({ top: ln.y, bottom: ln.y, items: [...ln.items] });
    }
    return out;
  };

  const answerClusters = cluster(right);
  if (answerClusters.length < 2) return null;
  const n = answerClusters.length;
  const promptClusters = cluster(left).slice(-n);
  if (promptClusters.length !== n) return null;
  // La primera fila debe empezar junto a la primera respuesta (no más de dos filas por encima)
  if (promptClusters[0].top - answerClusters[0].top > 40) return null;

  const icons = usable.filter((i) => PRIVATE_RE.test(i.str) && !textOf(i));
  const iconsOf: string[] = answerClusters.map(() => "");
  const consumed = new Set<RawItem>();
  for (const ic of icons) {
    let best = -1;
    let bestD = Infinity;
    answerClusters.forEach((c, k) => {
      const d = c.bottom - ic.transform[5];
      if (d >= -MATCH_ROW_DY && d < bestD && d <= 40) {
        best = k;
        bestD = d;
      }
    });
    if (best !== -1) {
      iconsOf[best] += (ic.str.match(PRIVATE_G) ?? []).join("");
      consumed.add(ic);
    }
  }

  const order = (a: RawItem, b: RawItem) => b.transform[5] - a.transform[5] || a.transform[4] - b.transform[4];
  const synthetic: RawItem[] = promptClusters.map((pc, k) => {
    pc.items.forEach((i) => consumed.add(i));
    answerClusters[k].items.forEach((i) => consumed.add(i));
    const prompt = cleanLine([...pc.items].sort(order).map(textOf).join(" "));
    const answer = cleanLine([...answerClusters[k].items].sort(order).map(textOf).join(" "));
    return {
      str: `${MATCH_MARK}${iconsOf[k]} ${prompt}${MATCH_SEP}${answer}`,
      transform: [1, 0, 0, 1, 44, pc.top],
      width: 100,
      height: 12,
    };
  });
  return [...items.filter((i) => !consumed.has(i)), ...synthetic];
}

/**
 * Procesa la página por bloques de pregunta ("Question N"), de modo que cada pregunta se
 * interprete por separado: opciones a/b/c/d con letra, o filas de emparejar.
 */
export function itemsToLines(items: RawItem[], pageHeight: number, selected?: Set<RawItem>): string[] {
  const heads = items
    .filter((i) => HEAD_ITEM_RE.test(i.str.trim()) && i.transform[4] < 60)
    .sort((a, b) => b.transform[5] - a.transform[5]);
  const bands: RawItem[][] = [[], ...heads.map(() => [] as RawItem[])];
  const bounds = heads.map((h) => h.transform[5] + 20);
  for (const it of items) {
    let k = -1;
    for (let j = 0; j < bounds.length; j++) if (it.transform[5] <= bounds[j]) k = j;
    bands[k + 1].push(it);
  }
  const out: string[] = [];
  bands.forEach((band, bi) => {
    if (!band.length) return;
    // La banda 0 es lo que queda sobre la primera pregunta (encabezados, resumen del intento)
    const withRows = (bi > 0 ? extractMatchingRows(band, pageHeight) : null) ?? band;
    out.push(...pageToLines(withRows, pageHeight, selected));
  });
  return out;
}

/** Intercala las líneas de opciones entre el resto del texto según su posición vertical. */
function mergeByPosition(rest: RawItem[], pageHeight: number, labels: RawItem[], optionLines: string[]): string[] {
  type Entry = { y: number; text: string };
  const entries: Entry[] = [];

  // Líneas del resto con su coordenada y (se agrupan igual que groupIntoLines)
  const valid = rest.filter((i) => typeof i.str === "string" && i.str.length > 0);
  const sorted = [...valid].sort((a, b) => {
    const dy = b.transform[5] - a.transform[5];
    return Math.abs(dy) > 0.01 ? dy : a.transform[4] - b.transform[4];
  });
  const groups: { y: number; h: number; items: RawItem[] }[] = [];
  for (const it of sorted) {
    const y = it.transform[5];
    const h = Math.max(it.height || 0, 6);
    const g = groups.find((gr) => Math.abs(gr.y - y) <= Math.max(3, Math.min(gr.h, h) * 0.45));
    if (g) g.items.push(it);
    else groups.push({ y, h, items: [it] });
  }
  for (const g of groups) {
    g.items.sort((a, b) => a.transform[4] - b.transform[4]);
    let text = "";
    let prevEnd: number | null = null;
    for (const it of g.items) {
      const x = it.transform[4];
      if (prevEnd !== null && x - prevEnd > g.h * 0.15 && !text.endsWith(" ") && !it.str.startsWith(" ")) text += " ";
      text += it.str;
      prevEnd = x + (it.width || 0);
    }
    const clean = cleanLine(text);
    if (!clean) continue;
    const inEdge = g.y > pageHeight * (1 - EDGE_ZONE) || g.y < pageHeight * EDGE_ZONE;
    if (inEdge && !KEEP_AT_EDGE_RE.test(clean)) continue;
    entries.push({ y: g.y, text: clean });
  }
  labels.forEach((l, i) => entries.push({ y: l.transform[5], text: optionLines[i] }));
  entries.sort((a, b) => b.y - a.y);
  return entries.map((e) => e.text);
}

/* ------------------- Opción marcada (círculo dibujado) ------------------- */

/** Letras de opción (a., b., c., d.) de una página. */
export function optionLabelsOf(items: RawItem[]): RawItem[] {
  return items.filter((i) => LABEL_RE.test(i.str.trim()) && i.transform[4] >= LABEL_X_MIN && i.transform[4] <= LABEL_X_MAX);
}

/** El círculo de cada opción está unos 22 pt a la izquierda de su letra; el marcado tiene el centro relleno. */
const RADIO_DX = [21.5, 22.5, 23.5];
const RADIO_DY = [-1.5, 0, 1.5];
const RADIO_MAX_LUM = 228;

/**
 * En las revisiones de Moodle sin íconos de texto, la opción que eligió el estudiante es un
 * círculo con el centro relleno (un dibujo, no texto). Se mira el centro del círculo de cada
 * letra en la página ya dibujada: si todos los puntos de muestra son oscuros, está marcado.
 */
export function detectSelectedLabels(
  ctx: Pick<CanvasRenderingContext2D, "getImageData" | "canvas">,
  labels: RawItem[],
  scale: number,
  pageHeight: number
): Set<RawItem> {
  const selected = new Set<RawItem>();
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  for (const l of labels) {
    const cy = l.transform[5] + Math.max(l.height || 10, 8) * 0.3;
    let brightest = 0;
    let ok = true;
    for (const dx of RADIO_DX) {
      for (const dy of RADIO_DY) {
        const px = Math.round((l.transform[4] - dx) * scale);
        const py = Math.round((pageHeight - (cy + dy)) * scale);
        if (px < 0 || py < 0 || px >= W || py >= H) {
          ok = false;
          continue;
        }
        const d = ctx.getImageData(px, py, 1, 1).data;
        brightest = Math.max(brightest, 0.299 * d[0] + 0.587 * d[1] + 0.114 * d[2]);
      }
    }
    if (ok && brightest < RADIO_MAX_LUM) selected.add(l);
  }
  return selected;
}

async function selectedLabelsOf(
  page: import("pdfjs-dist").PDFPageProxy,
  labels: RawItem[],
  pageHeight: number
): Promise<Set<RawItem>> {
  try {
    const scale = 2;
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement("canvas");
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return new Set();
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvas, viewport }).promise;
    return detectSelectedLabels(ctx, labels, scale, pageHeight);
  } catch {
    return new Set();
  }
}

/* ---------------------------- OCR de respaldo ---------------------------- */

interface OcrLine {
  text: string;
  bbox: { x0: number; y0: number; x1: number; y1: number };
}

function regionStats(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  const x0 = Math.max(0, Math.floor(x));
  const y0 = Math.max(0, Math.floor(y));
  const x1 = Math.min(W, Math.ceil(x + w));
  const y1 = Math.min(H, Math.ceil(y + h));
  if (x1 <= x0 || y1 <= y0) return { green: 0, red: 0, darkRatio: 0 };
  const data = ctx.getImageData(x0, y0, x1 - x0, y1 - y0).data;
  let green = 0;
  let red = 0;
  let dark = 0;
  const total = data.length / 4;
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    if (g > 110 && g > r + 40 && g > b + 40) green++;
    else if (r > 150 && r > g + 80 && r > b + 80) red++;
    else if (Math.abs(r - g) < 25 && Math.abs(g - b) < 25 && r < 150) dark++;
  }
  return { green, red, darkRatio: total ? dark / total : 0 };
}

/** Detecta palomita verde, X roja y círculo relleno junto a una línea de opción. */
function detectMarks(ctx: CanvasRenderingContext2D, bbox: OcrLine["bbox"]) {
  const h = Math.max(bbox.y1 - bbox.y0, 10);
  const pad = h * 0.3;
  const right = regionStats(ctx, bbox.x1 - h * 0.5, bbox.y0 - pad, h * 8, h + pad * 2);
  const left = regionStats(ctx, bbox.x0 - h * 6, bbox.y0 - pad, h * 6, h + pad * 2);
  const radio = regionStats(ctx, bbox.x0 - h * 2.6, bbox.y0, h * 2.4, h);
  const minPx = Math.max(12, h * 0.6);
  const green = right.green + left.green;
  const red = right.red + left.red;
  return {
    check: green >= minPx && green > red,
    cross: red >= minPx && red >= green,
    selected: radio.darkRatio > 0.1,
  };
}

const OPTION_START_RE = /^[a-fA-F][.)]\s?/;

async function ocrPage(
  page: import("pdfjs-dist").PDFPageProxy,
  worker: import("tesseract.js").Worker,
  pageHeightPx: number
): Promise<string[]> {
  const viewport = page.getViewport({ scale: 2 });
  const canvas = document.createElement("canvas");
  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return [];
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvas, viewport }).promise;

  const { data } = await worker.recognize(canvas, {}, { blocks: true });
  const ocrLines: OcrLine[] = [];
  for (const b of data.blocks ?? []) {
    for (const p of b.paragraphs ?? []) {
      for (const l of p.lines ?? []) {
        if (l.text && l.text.trim()) ocrLines.push({ text: l.text, bbox: l.bbox });
      }
    }
  }
  if (!ocrLines.length) {
    return data.text ? data.text.split("\n").map(cleanLine).filter(Boolean) : [];
  }

  ocrLines.sort((a, b) => a.bbox.y0 - b.bbox.y0 || a.bbox.x0 - b.bbox.x0);
  const out: string[] = [];
  for (const l of ocrLines) {
    let text = cleanLine(l.text);
    // El radio suele leerse como "O", "©" o "@" antes de la letra.
    text = text.replace(/^[^A-Za-z0-9¿¡]{0,3}\s*[Oo@©®(]?\s*(?=[a-fA-F][.)]\s)/, "");
    const inEdge = l.bbox.y0 < pageHeightPx * EDGE_ZONE || l.bbox.y1 > pageHeightPx * (1 - EDGE_ZONE);
    if (inEdge && !KEEP_AT_EDGE_RE.test(text)) continue;
    if (OPTION_START_RE.test(text)) {
      const m = detectMarks(ctx, l.bbox);
      text =
        (m.check ? CHECK_MARK : "") + (m.cross ? CROSS_MARK : "") + (m.selected ? SELECTED_MARK : "") + " " + text;
    }
    out.push(text);
  }
  return out;
}

/* ------------------------------ Lectura PDF ------------------------------ */

export async function readPdfFile(file: File, onProgress?: ProgressFn): Promise<PdfReadResult> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

  const data = new Uint8Array(await file.arrayBuffer());
  const loadingTask = pdfjs.getDocument({ data });
  const doc = await loadingTask.promise;
  const pages = doc.numPages;

  let worker: import("tesseract.js").Worker | null = null;
  let ocrPages = 0;
  const allLines: string[] = [];

  try {
    for (let p = 1; p <= pages; p++) {
      onProgress?.(`Leyendo ${file.name}: página ${p} de ${pages}`, ((p - 1) / pages) * 100);
      const page = await doc.getPage(p);
      const viewport = page.getViewport({ scale: 1 });
      const content = await page.getTextContent();
      const items = content.items.filter((i) => "str" in i) as unknown as RawItem[];
      // Una página con capa de texto (aunque solo tenga encabezado y pie, como la
      // última hoja de cada intento) no necesita OCR. Solo se usa OCR si no hay texto.
      const rawChars = items.reduce((n, i) => n + i.str.replace(/\s/g, "").length, 0);

      if (rawChars >= 20) {
        const labels = optionLabelsOf(items);
        const selected = labels.length ? await selectedLabelsOf(page, labels, viewport.height) : undefined;
        allLines.push(...itemsToLines(items, viewport.height, selected));
      } else {
        // Sin capa de texto: OCR de respaldo
        ocrPages++;
        onProgress?.(`Página ${p} de ${pages} sin texto: aplicando OCR (puede tardar)…`, ((p - 1) / pages) * 100);
        if (!worker) {
          const { createWorker } = await import("tesseract.js");
          worker = await createWorker(["eng", "spa"], 1, {
            logger: (m) => {
              if (m.status === "recognizing text") {
                onProgress?.(
                  `OCR página ${p} de ${pages}: ${Math.round(m.progress * 100)}%`,
                  ((p - 1 + m.progress) / pages) * 100
                );
              }
            },
          });
        }
        const ocrLines = await ocrPage(page, worker, viewport.height * 2);
        allLines.push(...ocrLines);
      }
      page.cleanup();
    }
  } finally {
    if (worker) await worker.terminate();
    await loadingTask.destroy();
  }

  onProgress?.("Analizando preguntas…", 100);
  return { text: allLines.join("\n"), pages, ocrPages };
}
