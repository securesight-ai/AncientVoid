import type { StatisticsReport } from "@ancientvoid/contracts";

/** T56.4 (AC-P56-5): CSV exakt der angezeigten Daten, aus dem geladenen Report. */
export function statisticsCsv(report: StatisticsReport, doneLabel: string): string {
  const line = (cells: (string | number | null)[]) => cells.map(c => (typeof c === "string" && /[",\n]/.test(c) ? `"${c.replaceAll("\"", "\"\"")}"` : String(c ?? ""))).join(",");
  const rows: string[] = [];
  rows.push(`# EPIC-P56 Statistik-Export · Schnitt: projekt=${report.filter.project ?? "-"} host=${report.filter.hostId ?? "-"} harness=${report.filter.harness ?? "-"} seit=${report.filter.since ?? "-"} bis=${report.filter.until ?? "-"}`);
  rows.push(`# Rollup-Stand: ${report.updatedAt ?? "noch kein Lauf"}`);
  rows.push("# Sessions je Adapter/Modell");
  rows.push(line(["adapter", "modell", "sessions", "offen", "fertig", "fehler", "unterbrochen", "gestoppt", "wall_p50_ms", "wall_p90_ms", "wall_p95_ms", "wall_n", "wall_fehlend", "aktiv_p50_ms", "aktiv_p95_ms", "zuge_p50", "zuge_p95"]));
  for (const s of report.sessions) {
    rows.push(line([s.adapter, s.model, s.sessions, s.openSessions, s.endReasons.completed, s.endReasons.error, s.endReasons.interrupted, s.endReasons.stopped, s.wallMs.p50, s.wallMs.p90, s.wallMs.p95, s.wallMs.n, s.wallMs.missing, s.activeMs.p50, s.activeMs.p95, s.turnsPerSession.p50, s.turnsPerSession.p95]));
  }
  rows.push("# Züge und Tokens je Adapter/Modell");
  rows.push(line(["adapter", "modell", "zuge", "fehlgeschlagen", "dauer_p50_ms", "dauer_p95_ms", "tokens_p50", "tokens_p95", "tokens_n", "tokens_fehlend", "geschaetzte_token_zuge"]));
  for (const tr of report.turns) {
    rows.push(line([tr.adapter, tr.model, tr.turns, tr.failedTurns, tr.durationMs.p50, tr.durationMs.p95, tr.tokens.p50, tr.tokens.p95, tr.tokens.n, tr.tokens.missing, tr.estimatedTokenTurns]));
  }
  rows.push("# Gates");
  if (report.gateWait) {
    const g = report.gateWait;
    rows.push(line(["gates", "beantwortet", "abgelaufen", "offen", "sofort_erlaubt", "warte_p50_ms", "warte_p95_ms", "warte_n", "warte_fehlend"]));
    rows.push(line([g.gates, g.answered, g.timedOut, g.open, g.autoApproved, g.waitMs.p50, g.waitMs.p95, g.waitMs.n, g.waitMs.missing]));
  }
  rows.push("# Tools");
  rows.push(line(["tool", "calls", "fehler", "ok", "iserror_unbelegt", "ohne_ergebnis", "fehlerquote"]));
  for (const tr of report.tools) {
    rows.push(line([tr.tool, tr.calls, tr.failed, tr.ok, tr.errorStatusUnknown, tr.unanswered, tr.failureRate]));
  }
  rows.push("# Recovery");
  rows.push(line(["p50_ms", "p90_ms", "p95_ms", "n", "fehlend"]));
  rows.push(line([report.recovery.p50, report.recovery.p90, report.recovery.p95, report.recovery.n, report.recovery.missing]));
  if (report.swarm) {
    const tm = report.swarm;
    rows.push("# Swarms (nur Projekt-/Zeitraum-Schnitt)");
    rows.push(line(["swarms", "aufgaben", "offen", "unbekannt", doneLabel, "failed", "worker_ende_quote", "retry_rate"]));
    rows.push(line([tm.swarms, tm.tasks, tm.open, tm.unknown, tm.done, tm.failed, tm.workerEndRate, tm.retryRate]));
  }
  rows.push("# Anomalien (über Gruppen-p95; Klein-n-Gruppen melden keine)");
  rows.push(line(["session", "adapter", "modell", "projekt", "wall_ms", "wall_p95", "zuge", "zuge_p95"]));
  for (const a of report.anomalies) {
    rows.push(line([a.sessionId, a.adapter, a.model, a.project, a.wallMs, a.wallP95, a.turns, a.turnsP95]));
  }
  return rows.join("\n") + "\n";
}
