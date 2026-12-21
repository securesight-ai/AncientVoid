/**
 * EPIC-P96 T96.14 S6m / Konzept §10: die Messspur. Rohereignisse (append-only), Kennzahlen daraus abgeleitet —
 * nie umgekehrt. Fehlende Werte bleiben `null`, nie `0` und nie geschätzt (Tokens/Kosten meldet nur der Provider).
 */

type MetricOutcome = "verified" | "failed" | "blocked" | "cancelled";

export type MetricEvent =
  | { type: "task.ready"; at: string; taskId: string }
  | { type: "task.dispatched"; at: string; taskId: string; attempt: number; sessionId: string; grantId: string; fencingToken: number }
  | { type: "task.dispatch_failed"; at: string; taskId: string; attempt: number; code: string }
  | {
      type: "task.ended";
      at: string;
      taskId: string;
      attempt: number;
      sessionId: string;
      outcome: MetricOutcome;
      /** Aus dem Session-Record des Providers; `null`: nicht gemeldet. */
      costUsd: number | null;
      tokensIn: number | null;
      tokensOut: number | null;
      /** Summe der geschätzten Tokens der Session (ADR-0006) — eine Schätzung, kein Zähler des Providers; `null`: nicht gemeldet. */
      tokensEst: number | null;
      repairs: number | null;
      blockerCode: string | null;
    }
  | { type: "human.intervention"; at: string; taskId: string | null; kind: string };

export interface TaskMetrics {
  taskId: string;
  attempts: number;
  /** Warten von „bereit“ bis zum ersten Dispatch. */
  queueMs: number | null;
  /** Summe der Laufzeiten aller beendeten Versuche. */
  runMs: number | null;
  outcome: MetricOutcome | null;
  costUsd: number | null;
  tokensIn: number | null;
  tokensOut: number | null;
  tokensEst: number | null;
  dispatchFailures: number;
}

const ms = (from: string, to: string): number => Math.max(0, Date.parse(to) - Date.parse(from));
const sumOrNull = (values: readonly (number | null)[]): number | null => {
  const known = values.filter((v): v is number => v !== null);
  return known.length === 0 ? null : known.reduce((a, b) => a + b, 0);
};

/** Je Task aus den Ereignissen; reihenfolgetreu, wiederholbar (gleiche Eingabe ⇒ gleiches Ergebnis). */
export function taskMetricsFrom(events: readonly MetricEvent[]): TaskMetrics[] {
  const ids = [...new Set(events.flatMap((e) => (e.type === "human.intervention" ? (e.taskId ? [e.taskId] : []) : [e.taskId])))];
  return ids.map((taskId) => {
    const own = events.filter((e) => "taskId" in e && e.taskId === taskId);
    const ready = own.find((e) => e.type === "task.ready");
    const dispatched = own.filter((e): e is Extract<MetricEvent, { type: "task.dispatched" }> => e.type === "task.dispatched");
    const ended = own.filter((e): e is Extract<MetricEvent, { type: "task.ended" }> => e.type === "task.ended");
    const runs = ended.map((end) => {
      const start = dispatched.find((d) => d.sessionId === end.sessionId);
      return start ? ms(start.at, end.at) : null;
    });
    return {
      taskId,
      attempts: dispatched.length,
      queueMs: ready && dispatched[0] ? ms(ready.at, dispatched[0].at) : null,
      runMs: sumOrNull(runs),
      outcome: ended.at(-1)?.outcome ?? null,
      costUsd: sumOrNull(ended.map((e) => e.costUsd)),
      tokensIn: sumOrNull(ended.map((e) => e.tokensIn)),
      tokensOut: sumOrNull(ended.map((e) => e.tokensOut)),
      tokensEst: sumOrNull(ended.map((e) => e.tokensEst)),
      dispatchFailures: own.filter((e) => e.type === "task.dispatch_failed").length,
    };
  });
}

export interface ProjectMetrics {
  tasks: TaskMetrics[];
  totals: {
    tasks: number;
    attempts: number;
    verified: number;
    runMs: number | null;
    costUsd: number | null;
    tokensEst: number | null;
    humanInterventions: number;
    dispatchFailures: number;
  };
}

/** Rollup über das ganze Projekt — exakt aus den Ereignissen reproduzierbar; unbekannte Summen bleiben `null`. */
export function projectMetricsFrom(events: readonly MetricEvent[]): ProjectMetrics {
  const tasks = taskMetricsFrom(events);
  return {
    tasks,
    totals: {
      tasks: tasks.length,
      attempts: tasks.reduce((a, t) => a + t.attempts, 0),
      verified: tasks.filter((t) => t.outcome === "verified").length,
      runMs: sumOrNull(tasks.map((t) => t.runMs)),
      costUsd: sumOrNull(tasks.map((t) => t.costUsd)),
      tokensEst: sumOrNull(tasks.map((t) => t.tokensEst)),
      humanInterventions: events.filter((e) => e.type === "human.intervention").length,
      dispatchFailures: tasks.reduce((a, t) => a + t.dispatchFailures, 0),
    },
  };
}
