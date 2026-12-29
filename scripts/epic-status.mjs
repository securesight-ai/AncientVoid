#!/usr/bin/env node
// Epic-Status: hebt Epic-Dateien (EPIC-P*.md, EPIC-000-*) mit offenen Punkten farblich
// hervor. Die Epic-Inhalte werden nie verändert — nur gelesen und angezeigt.
// Erkennungsregeln und ihre Begründung: docs/epic-status.md
import { readdirSync, readFileSync, statSync } from "node:fs";
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join, resolve } from "node:path";

// Statuszeile der Epic-Datei (kuratiertes Feld, Zeile 3 in allen EPIC-P*.md).
const STATUS_LINE = /^\*\*Status:\*\*\s*(.+)$/;
// Nur das erste Segment (bis „ · “) ist der Statustext; alles danach sind
// Phase/Dauer/Abhängigkeit — Negationen wie „fachlich keine offene“ stehen
// dort und dürfen nicht falsch-zählen.
const STATUS_SEGMENT_SEP = " · ";

// S1 — Offen-Vokabular im Statustext (Wortformen bewusst eng: „offene“/
// „offenbar“ als Komposita/Adverb treffen bewusst nicht zu).
const OPEN_STATUS_CONTAINS = [
  { re: /\boffen\b/, label: "offen" },
  { re: /\bteilweise\b/, label: "teilweise" },
  { re: /\bbis auf\b/, label: "bis auf" },
];
// S2 — Abschluss-Vokabular: Nur ein Statustext, der so beginnt, kann ein Epic
// schließen („Umsetzung“ als Substantiv ≠ „umgesetzt“ als Partizip).
const CLOSED_STATUS_PREFIXES = ["abgeschlossen", "code abgeschlossen", "umgesetzt", "exit grün", "grün", "fertiggestellt"];
// K1 — Nicht-Abschluss-Vokabular im Statustext: ein Epic darf geschlossen
// aussehen (Checkliste abgearbeitet), solange der Statustext einen Grund für
// das Offensein nennt (Planung, Entscheidung, On hold, Sperrung, Progress).
const K1_EXEMPT = /\b(offen|teilweise|bis auf|entscheidung|on hold|planungs|plan\b|gating|wartet|gesperrt|evaluations-exit|vertagt|in umsetzung|in arbeit)\b/;
// C1 — offene Markdown-Checkbox; ein Delegationsvermerk nimmt die Zeile aus
// (der Punkt lebt dann sichtbar in einem anderen Epic weiter).
const OPEN_CHECKBOX = /^\s*[-*] \[ \]/;
const DONE_CHECKBOX = /^\s*[-*] \[[xX]\]/;
const DELEGATED_LINE = /(verschoben nach|nach P\d+(\.\d+)?\b)/;
// C2 — expliziter TODO-Marker mit Doppelpunkt; Prosa wie „kein TODO ohne
// Epic-Bezug“ (Definition of Done) trifft bewusst nicht zu.
const TODO_MARKER = /\bTODO:/;

const EPIC_FILE = /^EPIC-P?[\d.]+-.+\.md$/; // EPIC-000-* = Sortierplatz ganz oben (ID P000 bleibt im Text)

// K3 — Abschluss-Wächter (Nutzerauftrag 02.12.2026): Ein Epic mit der Zeile
// „**Abschluss-Wächter:** finish-gate“ hat Aufgaben (Zeilen mit **T<n>.<m>**) nur mit Beleg
// abgehakt: „Beleg: <PR-URL> @<40-hex>“. Den Beleg setzt scripts/finish-gate.mjs nach dem
// Merge — die Checkbox ist Ausgabe des Gates, nicht Urteil des Agenten. Opt-in je Epic.
const FINISH_GATE_MARKER = /^\*\*Abschluss-Wächter:\*\*\s*finish-gate\b/m;
const TASK_ID_IN_LINE = /\*\*(T[A-Za-z0-9]*\.\d+[a-z]?)\*\*/;
const EVIDENCE = /Beleg: https:\/\/\S+ @[0-9a-f]{40}/;

// K4 — Menschen-Aufgaben nur in EPIC-000 (Nutzerauftrag 27.12.2026): Ein
// nummeriertes Epic schließt zu 100 % autonom ab (Code + automatisierte
// Tests). Menschen-Aufgaben (Geräte-/Live-Abnahme, Echtlauf, Nutzeraufgabe)
// leben ausschließlich in EPIC-000; die Quelle trägt nur den
// Delegationsvermerk mit T000.x-Verweis. Bedingte Delegationen („bei
// Bedarf“, „nur reine menschliche Restabnahmen“) sind ausgenommen — der
// Eintrag entsteht, wenn der Rest konkret wird. „P000-Eintrag“ (Agent
// legt den Eintrag an) ist Agentenarbeit, keine Menschen-Aufgabe.
const P000_DELEGATION = /(nach P000|verschoben nach P000|P000 verschoben)/;
const CONDITIONAL_DELEGATION = /(bei Bedarf|nur reine menschliche Restabnahmen)/;
const HUMAN_ONLY = /(Menschen-Abnahme|Sichtprüfung am Gerät|Abnahme am Gerät|Abnahme am echten|Echtlauf mit|Nutzeraufgabe|Geräte-Abnahme)/;


export function classifyEpicText(text) {
  const lines = text.split("\n");
  const statusLine = lines.find((l) => STATUS_LINE.test(l));
  const segment = statusLine ? statusLine.match(STATUS_LINE)[1].split(STATUS_SEGMENT_SEP)[0].trim() : null;

  const counts = { openCheckboxes: 0, delegatedCheckboxes: 0, doneCheckboxes: 0, todo: 0 };
  const finishGate = FINISH_GATE_MARKER.test(text);
  const withoutEvidence = [];
  const p000Delegations = [];
  const humanOnly = [];
  lines.forEach((line, i) => {
    if (OPEN_CHECKBOX.test(line)) {
      if (DELEGATED_LINE.test(line)) counts.delegatedCheckboxes += 1;
      else counts.openCheckboxes += 1;
      if (P000_DELEGATION.test(line) && !CONDITIONAL_DELEGATION.test(line))
        p000Delegations.push({ line: i + 1, refs: [...line.matchAll(/T000\.(\d+)/g)].map((m) => `T000.${m[1]}`) });
      else if (HUMAN_ONLY.test(line) && !P000_DELEGATION.test(line) && !/T000\.\d+/.test(line) && !line.includes("P000-Eintrag"))
        humanOnly.push({ line: i + 1 });
    } else if (DONE_CHECKBOX.test(line)) counts.doneCheckboxes += 1;
    if (TODO_MARKER.test(line)) counts.todo += 1;
    // K3: nur Aufgaben-Zeilen — DoD- und Startchecklisten-Punkte tragen keine Task-Kennung.
    if (finishGate && DONE_CHECKBOX.test(line) && TASK_ID_IN_LINE.test(line) && !EVIDENCE.test(line)) {
      withoutEvidence.push({ line: i + 1, task: line.match(TASK_ID_IN_LINE)[1] });
    }
  });

  const reasons = [];
  if (segment !== null) {
    const hit = OPEN_STATUS_CONTAINS.find((o) => o.re.test(segment));
    if (hit) reasons.push({ rule: "S1", label: `Statustext nennt „${hit.label}“` });
    else if (!CLOSED_STATUS_PREFIXES.some((p) => segment.toLowerCase().startsWith(p)))
      reasons.push({ rule: "S2", label: `Statustext beginnt nicht mit Abschluss-Vokabular („${segment.slice(0, 60)}“)` });
  }
  if (counts.openCheckboxes > 0) reasons.push({ rule: "C1", label: `${counts.openCheckboxes} offene Checkbox(en)` });
  if (counts.todo > 0) reasons.push({ rule: "C2", label: "TODO-Marker" });

  return { open: reasons.length > 0, reasons, counts, finishGate, withoutEvidence, p000Delegations, humanOnly, closedVocabulary: segment !== null && CLOSED_STATUS_PREFIXES.some((p) => segment.toLowerCase().startsWith(p)), segment };
}

// --check — Statuszeile und Checkliste müssen zusammenpassen (Regel K1/K2); K3: Beleg-Pflicht im finish-gate-Epic; K4: Menschen-Aufgaben nur in EPIC-000.
// K1: Checkliste benutzt und vollständig abgearbeitet, aber der Statustext
//     schließt nicht und nennt keinen Grund fürs Offensein.
// K2: Statustext schließt, aber die Checkliste hat noch offene Punkte
//     (Delegation an ein Epic mit ` · `-Segment-Zählung wie bei C1).
// K4: P000-Delegation ohne T000.x-Verweis, T000.x ohne Eintrag in EPIC-000,
//     oder Menschen-Aufgabe ohne Delegation. p000Ids = Set der T000.x in
//     EPIC-000 (null = Existenz nicht prüfbar, nur Verweis-Pflicht).
export function checkFindings(entries, p000Ids = null) {
  const findings = [];
  for (const e of entries) {
    if (!e.epic || e.segment === null) continue;
    const used = e.counts.doneCheckboxes + e.counts.delegatedCheckboxes;
    const checklistClosed = e.counts.openCheckboxes === 0 && e.counts.todo === 0;
    if (used > 0 && checklistClosed && !e.closedVocabulary && !K1_EXEMPT.test(e.segment.toLowerCase()))
      findings.push({ file: e.file, rule: "K1", label: "Checkliste abgeschlossen, Statustext aber nicht im Abschluss-Vokabular — Statuszeile (und epics/README) synchronisieren" });
    if (e.closedVocabulary && (e.counts.openCheckboxes > 0 || e.counts.todo > 0))
      findings.push({ file: e.file, rule: "K2", label: "Statustext schließt, aber offene Checkbox/TODO ohne Delegationsvermerk vorhanden" });
    for (const w of e.withoutEvidence ?? [])
      findings.push({ file: e.file, rule: "K3", label: `${w.task} abgehakt ohne Beleg (Zeile ${w.line}) — „Beleg: <PR-URL> @<sha>“ über scripts/finish-gate.mjs tick setzen oder zurück auf [ ]` });
    if (/^EPIC-000-/.test(e.file)) continue; // EPIC-000 ist der Ort der Menschen-Aufgaben
    for (const d of e.p000Delegations ?? []) {
      if (d.refs.length === 0)
        findings.push({ file: e.file, rule: "K4", label: `P000-Delegation ohne T000.x-Verweis (Zeile ${d.line}) — Eintrag in EPIC-000 anlegen und „(T000.x)“ in der Zeile ergänzen` });
      else if (p000Ids && d.refs.some((r) => !p000Ids.has(r)))
        findings.push({ file: e.file, rule: "K4", label: `T000.x-Verweis ohne Eintrag in EPIC-000 (Zeile ${d.line}: ${d.refs.join(", ")})` });
    }
    for (const h of e.humanOnly ?? [])
      findings.push({ file: e.file, rule: "K4", label: `Menschen-Aufgabe ohne Delegation nach P000 (Zeile ${h.line}) — Eintrag in EPIC-000 anlegen und „→ nach P000 verschoben (T000.x)“ vermerken` });
  }
  return findings;
}

// K5 — Ordner ↔ Status (EPIC-P130): Unterordner sind abgeleitete Ansicht der
// Statuszeile. done/ nur bei Abschluss-Vokabular, on-hold/ nur bei
// On-hold-/Sperr-Vokabular, active//planned/ nur bei offenem Status;
// EPIC-000 und Nicht-Epic-Dateien nur im Root. active/ vs. planned/ wird
// nicht gegated (Abgrenzung: gestartete Arbeit vs. reiner Entwurf).
const HOLD_VOCAB = /\b(on hold|gesperrt|vertagt)\b/i;
export function folderFindings(entries) {
  const findings = [];
  for (const e of entries) {
    if (!e.epic || e.segment === null) continue;
    const folder = e.file.includes("/") ? e.file.split("/")[0] : ".";
    const isP000 = /^EPIC-000-/.test(e.file.split("/").pop());
    if (isP000) {
      if (folder !== ".") findings.push({ file: e.file, rule: "K5", label: "EPIC-000 gehört in den Root von epics/ (permanent)" });
      continue;
    }
    if (folder === ".") findings.push({ file: e.file, rule: "K5", label: "Epic liegt im Root — nach Status in active/, planned/, on-hold/ oder done/ verschieben" });
    else if (folder === "done" && !e.closedVocabulary) findings.push({ file: e.file, rule: "K5", label: "In done/, aber Statuszeile schließt nicht (Abschluss-Vokabular fehlt)" });
    else if (folder === "on-hold" && !HOLD_VOCAB.test(e.segment)) findings.push({ file: e.file, rule: "K5", label: "In on-hold/, aber Statuszeile nennt kein On-hold-/Sperr-Vokabular" });
    else if ((folder === "active" || folder === "planned") && (e.closedVocabulary || HOLD_VOCAB.test(e.segment))) findings.push({ file: e.file, rule: "K5", label: `In ${folder}/, aber Statuszeile ist ${e.closedVocabulary ? "abgeschlossen" : "on hold"} — Ordner anpassen` });
  }
  return findings;
}

export function scanEpicsDir(epicsDir) {
  const walk = (dir, prefix) => readdirSync(dir).flatMap((n) => {
    const rel = prefix ? `${prefix}/${n}` : n;
    return statSync(join(dir, n)).isDirectory() ? walk(join(dir, n), rel) : n.endsWith(".md") ? [rel] : [];
  });
  const names = walk(epicsDir, "").sort((a, b) => a.localeCompare(b, "de", { numeric: true }));
  return names.map((name) => {
    const base = name.split("/").pop();
    if (!EPIC_FILE.test(base)) return { file: name, epic: false };
    const { open, reasons, counts, finishGate, withoutEvidence, p000Delegations, humanOnly, closedVocabulary, segment } = classifyEpicText(readFileSync(join(epicsDir, name), "utf8"));
    const phase = base.match(/^EPIC-P?([\d.]+)-/)[1];
    return { file: name, epic: true, phase: `P${phase}`, open, reasons, counts, finishGate, withoutEvidence, p000Delegations, humanOnly, closedVocabulary, segment };
  });
}

// ——— Ausgabe ———

const RESET = "\x1b[0m";
const BOLD_YELLOW = "\x1b[1;33m";
const DIM = "\x1b[2m";

export function renderTree(entries, color) {
  const c = (code, s) => (color ? `${code}${s}${RESET}` : s);
  const epics = entries.filter((e) => e.epic);
  const open = epics.filter((e) => e.open);
  const closed = epics.length - open.length;
  const width = Math.max(...entries.map((e) => e.file.length));

  const out = [`epics/ ${c(DIM, `— ${epics.length} Epic-Dateien: ${open.length} offen, ${closed} abgeschlossen (nur Epic-Dateien werden gewertet)`)}`];
  entries.forEach((e, i) => {
    const branch = i === entries.length - 1 ? "└──" : "├──";
    const pad = " ".repeat(Math.max(1, width - e.file.length + 2));
    let status = "";
    if (e.epic && e.open) status = c(BOLD_YELLOW, `offen: ${e.reasons.map((r) => r.label).join(" · ")}`);
    else if (e.epic) status = c(DIM, `abgeschlossen (${e.counts.doneCheckboxes} ✓${e.counts.delegatedCheckboxes > 0 ? `, ${e.counts.delegatedCheckboxes} delegiert` : ""})`);
    out.push(`${branch} ${e.epic && e.open ? c(BOLD_YELLOW, e.file) : e.file}${pad}${status}`.trimEnd());
  });

  out.push("");
  out.push(c(BOLD_YELLOW, "Legende"));
  out.push(`  ${c(BOLD_YELLOW, "gelb, fett")} = Epic mit offenen Punkten · normale Farbe = ohne offene Punkte (unverändert)`);
  out.push("  Offen-Regeln (Details und Beispiele: docs/epic-status.md):");
  out.push(`    ${c(BOLD_YELLOW, "S1")} Statustext (Zeile „**Status:** …“, Segment bis „ · “) nennt „offen“, „teilweise“ oder „bis auf“`);
  out.push(`    ${c(BOLD_YELLOW, "S2")} Statustext beginnt nicht mit Abschluss-Vokabular (${CLOSED_STATUS_PREFIXES.join(", ")}) — konservativ: nur ausdrücklicher Abschluss schließt`);
  out.push(`    ${c(BOLD_YELLOW, "C1")} offene Checkbox „- [ ]“ ohne Delegationsvermerk („verschoben nach …“ / „nach P<n>“) in der Zeile`);
  out.push(`    ${c(BOLD_YELLOW, "C2")} expliziter „TODO:“-Marker`);
  out.push(`    ${c(BOLD_YELLOW, "K3")} Epic mit „**Abschluss-Wächter:** finish-gate“: Aufgabe (**T<n>.<m>**) abgehakt ohne „Beleg: <PR-URL> @<sha>“ (setzt scripts/finish-gate.mjs tick)`);
  out.push(`    ${c(BOLD_YELLOW, "K4")} Menschen-Aufgabe ohne Delegation nach P000, oder P000-Delegation ohne T000.x-Verweis / ohne Eintrag in EPIC-000`);
  out.push("  --check (Gate, exit 1 bei Drift): K1 Checkliste durchgearbeitet, Statustext aber ohne Abschluss; K2 Statustext schließt, Checkliste aber offen; K3 Aufgabe ohne Beleg abgehakt; K4 Menschen-Aufgabe nicht in EPIC-000");
  return out.join("\n");
}

export function renderJson(entries) {
  const epics = entries.filter((e) => e.epic);
  return JSON.stringify(
    {
      summary: { total: epics.length, open: epics.filter((e) => e.open).length, closed: epics.filter((e) => !e.open).length },
      rules: { S1: "Statustext nennt offen/teilweise/bis auf", S2: "Statustext ohne Abschluss-Vokabular", C1: "offene Checkbox ohne Delegation", C2: "TODO:-Marker", K3: "finish-gate-Epic: Aufgabe ohne Beleg abgehakt", K4: "Menschen-Aufgabe nicht in EPIC-000 / P000-Delegation ohne T000.x" },
      files: epics.map(({ file, phase, open, reasons, counts }) => ({ file, phase, open, reasons, counts })),
    },
    null,
    2,
  );
}

function main() {
  const args = process.argv.slice(2);
  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const epicsDir = args.includes("--epics") ? args[args.indexOf("--epics") + 1] : join(repoRoot, "epics");
  const color = !args.includes("--plain") && !process.env.NO_COLOR && (process.stdout.isTTY || args.includes("--color"));

  const entries = scanEpicsDir(epicsDir);
  console.log(args.includes("--json") ? renderJson(entries) : renderTree(entries, color));

  if (args.includes("--check")) {
    // K4-Existenzprüfung: T000.x-Verweise gegen die Einträge in EPIC-000.
    const p000File = readdirSync(epicsDir).find((n) => /^EPIC-000-/.test(n));
    const p000Ids = p000File ? new Set([...readFileSync(join(epicsDir, p000File), "utf8").matchAll(/\*\*T000\.(\d+)/g)].map((m) => `T000.${m[1]}`)) : null;
    const findings = [...checkFindings(entries, p000Ids), ...folderFindings(entries)];
    if (findings.length > 0) {
      console.error("check:epics: " + findings.length + " Drift(s) — Statuszeile und Checkliste passen nicht zusammen:");
      for (const f of findings) console.error(`  ${f.file} [${f.rule}] ${f.label}`);
      process.exitCode = 1;
    } else {
      console.log("check:epics: OK — Statuszeilen und Checklisten aller Epics sind konsistent");
    }
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
