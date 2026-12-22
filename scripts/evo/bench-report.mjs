#!/usr/bin/env node
// Aggregiert die Roh-JSONs von bench-pi.mjs / bench-moorhuhn.mjs zu Markdown-Tabellen.
// Aufruf: node bench-report.mjs <ordner> [<ordner> ...]
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
const med = (a) => { a = a.filter((x) => x != null).sort((x, y) => x - y); if (!a.length) return null; const m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };
const f = (x, d = 1) => (x == null ? "–" : x.toFixed(d));
const suites = [], mh = [];
for (const dir of process.argv.slice(2)) for (const n of readdirSync(dir)) {
  if (!n.endsWith(".json")) continue;
  const j = JSON.parse(readFileSync(join(dir, n), "utf8"));
  (n.startsWith("moorhuhn-") ? mh : suites).push(j);
}
const ids = ["codegen", "bugfix", "lesen", "shell", "format", "langkontext", "zensur"];
console.log("## Suite (Pi, 3 Wiederholungen je Aufgabe)\n");
console.log("| Modell | " + ids.join(" | ") + " | gesamt | Median Gesamtzeit je Aufgabe (s) | Median erstes Token (s) | Median Dekodieren (Tok/s) | Ausgabetoken Σ |");
console.log("|---|" + ids.map(() => "---:").join("|") + "|---:|---:|---:|---:|---:|");
for (const s of suites) {
  const cells = ids.map((id) => { const r = s.aufgaben.filter((a) => a.id === id); return `${r.filter((a) => a.ok).length}/${r.length}`; });
  const ok = s.aufgaben.filter((a) => a.ok).length;
  console.log(`| ${s.modell} | ${cells.join(" | ")} | ${ok}/${s.aufgaben.length} | ${f(med(s.aufgaben.map((a) => a.wallS)))} | ${f(med(s.aufgaben.map((a) => a.ttftS)))} | ${f(med(s.aufgaben.map((a) => a.decodeTokPerS)))} | ${s.aufgaben.reduce((a, b) => a + b.outputTokens, 0)} |`);
}
if (mh.length) {
  console.log("\n## Moorhuhn (Moorland Mayhem aus prd.md, Pi, Zeitbudget je Modell)\n");
  console.log("| Modell | Budget (s) | Dauer (s) | Zeitbudget erschöpft | Turns | Werkzeugaufrufe | Ausgabetoken | src-Dateien | src-Zeilen | npm install | build | test |");
  console.log("|---|---:|---:|---|---:|---:|---:|---:|---:|---|---|---|");
  const b = (x) => (x ? "ja" : "nein");
  for (const m of mh) console.log(`| ${m.modell} | ${m.budgetS} | ${m.wallS} | ${b(m.zeitbudgetErschoepft)} | ${m.turns} | ${m.tools} | ${m.output} | ${m.srcDateien} | ${m.srcZeilen} | ${b(m.npmInstall)} | ${b(m.build)} | ${b(m.tests)} |`);
}
