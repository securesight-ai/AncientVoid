#!/usr/bin/env node
/**
 * EPIC-P92 T92.3 — Messlauf K8: Was kostet die Ergebnis-Suche am Zugende?
 *
 *   node scripts/messlauf-p92-zugende.mjs [--root <ordner>] [--exclude data,tmp] [--sessions 20] [--runden 3] [--json]
 *
 * Fährt `collectArtifacts` so oft parallel, wie Sessions gleichzeitig ein Zugende haben
 * (Standard 20, K8), im größten realen Arbeitsordner (Standard: dieses Checkout — der
 * direkte Arbeitsort nach ADR-0057, also **mit** node_modules im Baum). Misst je Lauf die
 * Dauer der Suche und die längste Blockierung des Event-Loops (10-ms-Taktgeber).
 * Fenster: die letzten 24 Stunden. `--exclude` entspricht dem Beschnitt, den der Hub übergibt
 * (Datadir im Arbeitsordner). Ablage der Zahlen: docs/messlauf/ (Skill messlauf).
 * Exit 0 = Budget gehalten (p95 unter ARTIFACT_SCAN_BUDGET_MS), 1 = überschritten, 2 = Fehler.
 */
import { collectArtifacts } from "../apps/hub/src/features/artifacts/infrastructure/collect.ts";

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const root = opt("--root", process.cwd());
const sessions = Number(opt("--sessions", "20"));
const runden = Number(opt("--runden", "3"));
const exclude = String(opt("--exclude", "")).split(",").map((d) => d.trim()).filter(Boolean);
const json = args.includes("--json");

if (!root || !Number.isFinite(sessions) || sessions < 1 || !Number.isFinite(runden) || runden < 1) {
  console.error("usage: node scripts/messlauf-p92-zugende.mjs [--root <ordner>] [--exclude data] [--sessions 20] [--runden 3] [--json]");
  process.exit(2);
}

const BUDGET_MS = 1500;
const now = Date.now();

// Längste Verspätung eines 10-ms-Takts = Blockierung des Event-Loops.
let last = performance.now();
let maxLagMs = 0;
const ticker = setInterval(() => {
  const t = performance.now();
  maxLagMs = Math.max(maxLagMs, t - last - 10);
  last = t;
}, 10);

const quantil = (werte, q) => {
  const s = [...werte].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))];
};

const zeilen = [];
let fehler = 0;
for (let r = 1; r <= runden; r++) {
  const starte = performance.now();
  const laeufe = await Promise.all(
    Array.from({ length: sessions }, async (_, i) => {
      const t0 = performance.now();
      try {
        const res = await collectArtifacts({ root, sessionId: `messlauf-${r}-${i}`, sinceMs: now - 24 * 3600_000, untilMs: now + 1000, knownHashes: new Set(), excludeDirs: exclude });
        return { ms: performance.now() - t0, artifacts: res.artifacts.length, omitted: res.omitted, reason: res.reason };
      } catch (err) {
        fehler++;
        return { ms: performance.now() - t0, artifacts: 0, omitted: 0, reason: err instanceof Error ? err.message : String(err) };
      }
    }),
  );
  const dauer = laeufe.map((l) => l.ms);
  const grund = new Set(laeufe.map((l) => l.reason).filter(Boolean));
  zeilen.push({
    runde: r,
    sessions: sessions,
    wandMs: Math.round(performance.now() - starte),
    p50Ms: Math.round(quantil(dauer, 0.5)),
    p95Ms: Math.round(quantil(dauer, 0.95)),
    maxMs: Math.round(Math.max(...dauer)),
    ergebnisse: laeufe.reduce((n, l) => n + l.artifacts, 0),
    abgebrochen: [...grund],
  });
}
clearInterval(ticker);

const p95 = quantil(
  zeilen.map((z) => z.p95Ms),
  0.5,
);
const ergebnis = {
  root,
  excludeDirs: exclude,
  sessions,
  runden,
  budgetMs: BUDGET_MS,
  rundenErgebnisse: zeilen,
  eventLoopMaxLagMs: Math.round(maxLagMs * 10) / 10,
  fehler,
  urteil: p95 <= BUDGET_MS ? "Budget gehalten" : "Budget überschritten",
};
if (json) console.log(JSON.stringify(ergebnis, null, 2));
else {
  console.log(`EPIC-P92 Zugende-Suche · ${sessions} Sessions parallel · ${runden} Runden · ${root}${exclude.length ? ` · Beschnitt: ${exclude.join(", ")}` : ""}`);
  console.log("Runde  Wand(ms)  p50(ms)  p95(ms)  max(ms)  Ergebnisse  Abbrüche");
  for (const z of zeilen) console.log(`${String(z.runde).padEnd(6)} ${String(z.wandMs).padEnd(9)} ${String(z.p50Ms).padEnd(8)} ${String(z.p95Ms).padEnd(8)} ${String(z.maxMs).padEnd(8)} ${String(z.ergebnisse).padEnd(11)} ${z.abgebrochen.join("; ") || "—"}`);
  console.log(`Event-Loop längste Blockierung: ${ergebnis.eventLoopMaxLagMs} ms · Fehler: ${fehler}`);
  console.log(`Urteil: ${ergebnis.urteil} (p95 ${p95} ms gegen Budget ${BUDGET_MS} ms)`);
}
process.exit(fehler > 0 ? 2 : ergebnis.urteil === "Budget gehalten" ? 0 : 1);
