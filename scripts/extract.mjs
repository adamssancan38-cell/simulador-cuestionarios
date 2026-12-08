import fs from "node:fs";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
const file = process.argv[2];
const data = new Uint8Array(fs.readFileSync(file));
const doc = await getDocument({ data, useSystemFonts: true }).promise;
const out = [];
for (let p = 1; p <= doc.numPages; p++) {
  const page = await doc.getPage(p);
  const vp = page.getViewport({ scale: 1 });
  const c = await page.getTextContent();
  out.push({ h: vp.height, items: c.items.filter((i) => "str" in i).map((i) => ({ str: i.str, transform: i.transform, width: i.width, height: i.height })) });
}
fs.writeFileSync(process.argv[3], JSON.stringify(out));
console.log("pages", out.length);
