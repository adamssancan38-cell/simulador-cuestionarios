import fs from "node:fs";
import { itemsToLines } from "../src/lib/pdfReader";
import { parseQuestionText } from "../src/lib/parseText";
const pages = JSON.parse(fs.readFileSync("/tmp/items.json", "utf8"));
const lines: string[] = [];
for (const p of pages) lines.push(...itemsToLines(p.items, p.h));
fs.writeFileSync("/tmp/lines.txt", lines.join("\n"));
const r = parseQuestionText(lines.join("\n"));
console.log({ blocks: r.blocks, unique: r.unique, toReview: r.toReview, dup: r.duplicates });
const letters = "ABCD";
r.questions.forEach((q, i) => {
  if (i < 3 || q.review || q.options.length !== 4 || q.text.length > 200 || q.options.some((o) => o.length > 160)) {
    console.log(`\n#${i + 1} ${q.text}`);
    q.options.forEach((o, k) => console.log(`  ${q.correctIndex === k ? "*" : " "} ${letters[k]}) ${o}`));
    if (q.review) console.log("  REVISAR:", q.reviewReason);
  }
});
for (const key of ["análisis de sensibilidad", "formulación investigable", "observación participante"]) {
  const q = r.questions.find((x) => x.text.includes(key));
  if (!q) { console.log("NO", key); continue; }
  console.log(`\n>> ${q.text}`);
  q.options.forEach((o, k) => console.log(`  ${q.correctIndex === k ? "*" : " "} ${letters[k]}) ${o}`));
}
// Verificación cruzada con "The correct answer is:" del propio PDF
const txt = lines.join("\n");
const re = /Question \d+ Flag question[\s\S]*?The correct answer is:\s*(.*)/g;
let bad = 0, checked = 0;
const blocks = txt.split(/\nQuestion \d+ Flag question/).slice(1);
for (const b of blocks) {
  const m = /The correct answer is:\s*(.*)/.exec(b);
  if (!m) continue;
  const stem = b.split("\n").find((l) => /^[¿A-ZÁÉÍÓÚ]/.test(l) && !/^(Correct|Incorrect)/.test(l) && !/^\uE002/.test(l));
  const q = r.questions.find((x) => stem && x.text.startsWith(stem.slice(0, 200)));
  if (!q || q.correctIndex === null) continue;
  checked++;
  const want = m[1].trim().replace(/\s+/g, " ");
  if (!q.options[q.correctIndex].startsWith(want.slice(0, 20))) { bad++; console.log("DISCREPANCIA:", q.text, "=>", q.options[q.correctIndex], "| PDF:", want); }
}
console.log({ checked, bad });
