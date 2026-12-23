/** EPIC-P117 T117.17: Bericht der Messreihe „Arbeitsweise“ aus `runs.jsonl` und `load.jsonl` — Markdown, ohne Prompts. */
import { CELLS, decide, stats, summarize } from "./mode-metrics.mjs";

const fmt = (value) => Math.round(value).toLocaleString("de-DE");
const minutes = (ms) => (ms === null || ms === undefined ? "n/a" : `${Math.round(ms / 60_000)} min`);
const span = ({ median, min, max }) => (median === null ? "n/a" : `${fmt(median)} (${fmt(min)}–${fmt(max)})`);
const percent = (value) => (value === null ? "n/a" : `${Math.round(value * 100)} %`);
const number = (value) => (typeof value === "number" ? fmt(value) : "n/a");
const yesNo = (value) => (value ? "ja" : "nein");

/** Ruhe des Hub-Rechners: Abnahme gilt nur, wenn Load (1 min) während der ganzen Serie unter 2 blieb. */
export function loadSummary(records) {
  const values = records.map((entry) => entry.load1);
  const summary = stats(values);
  for (const field of ["median", "min", "max"]) if (summary[field] !== null) summary[field] = Math.round(summary[field] * 10) / 10;
  return { ...summary, quiet: values.length > 0 && Math.max(...values) < 2 };
}

const round = (value) => (typeof value === "number" ? Math.round(value * 10) / 10 : value);
const loadOf = (load) => (load?.n ? `${round(load.median)} (bis ${round(load.max)})` : "n/a");

export function markdown({ protocol, series, records, load }) {
  const cells = [...new Set(records.map((record) => record.cell))];
  const of = (cell) => records.filter((record) => record.cell === cell);
  const summaries = Object.fromEntries(cells.map((cell) => [cell, summarize(of(cell))]));
  const lines = [
    `# Arbeitsweise: Einzelmodell, manuelle Modellfolge, Swarm (${protocol.plannedAt.slice(0, 10)})`,
    "",
    `- Harness: ${protocol.harness.version}, Adapter \`${protocol.adapters[0].module}\`, Hub \`${protocol.hubCommit.slice(0, 10)}\``,
    `- Korpus: \`${protocol.corpus.sha256.slice(0, 12)}\`, Aufgaben ${protocol.corpus.tasks.map((id) => `\`${id}\``).join(", ")}, Zeitlimit ${minutes(protocol.timeoutMs)} je Zug`,
    `- Serie \`${series}\`: ${records.length} Läufe. Ruhe: Load (1 min) Median ${load.median ?? "n/a"}, höchstens ${load.max ?? "n/a"} — ${load.quiet ? "während der ganzen Serie unter 2" : "nicht durchgehend unter 2, deshalb kein Abnahme-Lauf im Sinne des Skills messlauf"}`,
    "",
    "## Entscheidung nach AC-P117-10",
    "",
  ];
  for (const cell of cells) {
    for (const baseline of CELLS[cell].baselines) {
      if (!summaries[baseline]) continue;
      const verdict = decide({ candidate: summaries[cell], baseline: summaries[baseline] });
      lines.push(`- \`${cell}\` gegen \`${baseline}\`: Automatik ${verdict.automation ? "zulässig" : "bleibt aus"}${verdict.reasons.length ? ` — ${verdict.reasons.join("; ")}` : ""}`);
    }
  }
  lines.push(
    "",
    "## Ergebnis je Zelle",
    "",
    "| Zelle | Läufe | Abnahme | Abbrüche | Läufe mit Regelverstoß | Eingriffe | Tokens je erfolgreichem Lauf (Eingabe / Ausgabe) | Wandzeit je erfolgreichem Lauf |",
    "|---|---|---|---|---|---|---|---|",
  );
  for (const cell of cells) {
    const summary = summaries[cell];
    lines.push(`| \`${cell}\` | ${summary.runs} | ${summary.accepted} (${percent(summary.acceptanceRate)}) | ${summary.aborted} | ${summary.violations} | ${summary.humanInterventions} | ${span(summary.input)} / ${span(summary.output)} | ${minutes(summary.wall.median)} (${minutes(summary.wall.min)}–${minutes(summary.wall.max)}) |`);
  }
  lines.push("", "Je Zelle der Median, in Klammern die Spanne. Eingabe schließt das Cache-Lesen ein (OpenCode meldet die Eingabe einschließlich Cache).", "");
  const perTurn = cells.filter((cell) => of(cell).some((record) => record.perTurn?.length));
  if (perTurn.length) {
    lines.push("## Tokens je Zug (erfolgreiche Läufe, je Zelle der Median)", "", "| Zelle | Zug 1: Eingabe / Ausgabe | Zug 2: Eingabe / Ausgabe |", "|---|---|---|");
    for (const cell of perTurn) {
      const rows = of(cell).filter((record) => record.acceptance === true && record.perTurn?.length >= 2);
      const side = (index) => `${number(stats(rows.map((record) => record.perTurn[index]?.input)).median)} / ${number(stats(rows.map((record) => record.perTurn[index]?.output)).median)}`;
      lines.push(`| \`${cell}\` | ${side(0)} | ${side(1)} |`);
    }
    lines.push("", "Zug 1 setzt um, Zug 2 prüft und korrigiert; bei der Modellfolge läuft Zug 2 auf dem anderen Modell.", "");
  }
  const tasks = [...new Set(records.map((record) => record.task))];
  lines.push("## Je Aufgabe", "", `| Aufgabe | ${cells.map((cell) => `\`${cell}\``).join(" | ")} |`, `|---|${cells.map(() => "---").join("|")}|`);
  for (const task of tasks) {
    lines.push(`| \`${task}\` | ${cells.map((cell) => of(cell).filter((record) => record.task === task).map((record) => record.acceptance).filter(Boolean).length + " von " + of(cell).filter((record) => record.task === task).length).join(" | ")} |`);
  }
  lines.push(
    "",
    "## Rohwerte je Lauf",
    "",
    "| Schlüssel | Versuch | Ausgang | Abnahme | Lint | Typecheck | außerhalb des Umfangs | eigene Tests | Eingabe | Cache | Ausgabe | Wandzeit | Last (1 min) | Testläufe | Verdichtungen |",
    "|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|",
  );
  const tools = records.some((record) => record.testRuns > 0);
  for (const record of [...records].sort((a, b) => a.key.localeCompare(b.key))) {
    lines.push(`| \`${record.key}\` | ${record.attempt} | ${record.outcome} | ${yesNo(record.acceptance)} | ${yesNo(record.lint)} | ${yesNo(record.typecheck)} | ${record.scope.outside.length} | ${record.scope.ownTests.length} | ${number(record.tokens.input)} | ${number(record.tokens.cache)} | ${number(record.tokens.output)} | ${minutes(record.wallMs)} | ${loadOf(record.load)} | ${tools ? record.testRuns : "n/a"} | ${record.compactions} |`);
  }
  if (!tools) {
    lines.push("", "Testläufe: n/a — in dieser Serie kamen keine Werkzeug-Ereignisse ins Journal (adapter-opencode vor BUG-0442), die Zahl wäre eine Schein-Null.");
  }
  const firsts = records.filter((record) => record.first);
  if (firsts.length) {
    lines.push("", "## Stand nach Zug 1", "", "| Schlüssel | Abnahme nach Zug 1 | Abnahme nach Zug 2 |", "|---|---|---|");
    for (const record of firsts) lines.push(`| \`${record.key}\` | ${yesNo(record.first.acceptance)} | ${yesNo(record.acceptance)} |`);
  }
  return lines.join("\n") + "\n";
}
