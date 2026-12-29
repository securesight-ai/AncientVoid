import {
  CHECKPOINT_TITLES_MAX,
  planCounts,
  planPayloads,
  SESSION_CHECKPOINT,
  type CheckpointReport,
  type EmittedEvent,
  type PlanReport,
  type SessionCheckpoint,
  type SessionPlan,
  type SessionTask,
} from "@ancientvoid/contracts";

/** ADR-0174: was der Hub aus einem Planstand macht — Journal-Ereignisse und Text für den nächsten Agenten. */

const clip = (text: string, max: number): string => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

const summary = (plan: SessionPlan): string => {
  const { done, total } = planCounts(plan.tasks);
  return `Plan: ${done}/${total} erledigt`;
};

export function planEvents(plan: SessionPlan): EmittedEvent[] {
  return planPayloads(plan).map((payload) => ({ type: "system", summary: summary(plan), payload }));
}

/** Der Schritt, mit dem ein Plan fertig wird — nicht jeder erledigte Schritt und kein schon fertig gemeldeter Plan. */
export function completesPlan(before: SessionPlan | null, after: SessionPlan): boolean {
  const [old, now] = [planCounts(before?.tasks ?? []), planCounts(after.tasks)];
  return old.total > old.done && now.total > 0 && now.done === now.total;
}

type Named = Pick<SessionTask, "title" | "status"> & { id?: string };

/** Beispielwörter aus älteren Fassungen des Befehls; sie waren nie Aufgaben und dürfen verschwinden. */
const EXAMPLE = /^(?:Fertig|Läuft|Offen|<.*>)$/;

/** Offene Punkte, die im neuen Stand weder unter ihrem Titel noch unter ihrer Nummer vorkommen (ADR-0181). */
export function lostTasks<T extends Named>(before: readonly T[], after: readonly Named[]): T[] {
  const [titles, ids] = [new Set(after.map((t) => t.title)), new Set(after.map((t) => t.id))];
  return before.filter((t) => (t.status === "pending" || t.status === "in_progress") && !EXAMPLE.test(t.title) && !titles.has(t.title) && !(t.id !== undefined && ids.has(t.id)));
}

/**
 * Eine neue Liste darf keinen offenen Punkt still verlieren. Nennt sie nur bekannte Punkte, ist sie eine Teilmeldung und die
 * übrigen bleiben stehen. Bringt sie neue mit und lässt offene weg, ist unklar, was gilt: Dann nennt ein Satz die fehlenden.
 */
export function withoutLoss(before: readonly SessionTask[], report: PlanReport): PlanReport | string {
  const lost = lostTasks(before, report.tasks);
  if (lost.length === 0) return report;
  const named = new Map(report.tasks.map((t) => [t.title, t]));
  if (report.tasks.length === 0 || !report.tasks.every((t) => before.some((b) => b.title === t.title)))
    return `Nicht übernommen, in deiner neuen Liste fehlen offene Punkte:\n${lost.map((t) => `[ ] ${t.title}`).join("\n")}\nNimm sie mit auf. Fällt einer weg, melde ihn mit [-].`;
  const tasks = before.filter((t) => !EXAMPLE.test(t.title)).map(({ title, description, status }) => named.get(title) ?? { title, ...(description ? { description } : {}), status });
  return { ...report, tasks };
}

export function checkpointEvent(
  plan: SessionPlan | null,
  report: { reason: SessionCheckpoint["reason"]; note?: string; progress?: CheckpointReport["progress"] },
): EmittedEvent {
  const titles = (status: SessionTask["status"]) =>
    (plan?.tasks ?? []).filter((t) => t.status === status).slice(0, CHECKPOINT_TITLES_MAX).map((t) => clip(t.title, 120));
  const counts = plan ? planCounts(plan.tasks) : null;
  const tasks = counts ? { total: counts.total, done: counts.done, running: titles("in_progress"), open: titles("pending") } : null;
  return {
    type: "system",
    summary: clip(`Checkpoint${counts ? ` ${counts.done}/${counts.total}` : ""}${report.note ? `: ${report.note}` : ""}`, 200),
    payload: { kind: SESSION_CHECKPOINT, ...report, tasks },
  };
}

const MARK: Record<SessionTask["status"], string> = { completed: "x", in_progress: "/", pending: " ", cancelled: "-" };

/**
 * Der Plan in der Schreibweise von `hubctl plan`. Laufendes und Offenes steht zuerst: reicht der Platz nicht,
 * fällt Erledigtes weg, und was fehlt, wird gezählt.
 */
export function planText(plan: SessionPlan, budget = 800): string[] {
  const { done, total } = planCounts(plan.tasks);
  if (total === 0) return [];
  const rank = (t: SessionTask) => ["in_progress", "pending", "completed"].indexOf(t.status);
  const sorted = plan.tasks.filter((t) => t.status !== "cancelled").sort((a, b) => rank(a) - rank(b) || a.order - b.order);
  const lines: string[] = [];
  let left = budget;
  for (const task of sorted) {
    const line = `- [${MARK[task.status]}] ${clip(task.title, 120)}`;
    left -= line.length + 1;
    if (left < 0) break;
    lines.push(line);
  }
  const rest = sorted.length - lines.length;
  return [`Arbeitsplan (${done} von ${total} erledigt; [/] läuft, [ ] offen, [x] fertig):`, ...lines, ...(rest > 0 ? [`- … und ${rest} weitere`] : [])];
}
