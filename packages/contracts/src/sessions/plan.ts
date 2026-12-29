import { z } from "zod";
import { MAX_EVENT_PAYLOAD_BYTES } from "./event.ts";
import { SESSION_CHECKPOINT, SessionCheckpoint } from "./checkpoint.ts";
import {
  isPlanTool,
  planToolName,
  readPlanEvent,
  SessionTaskStatus,
  TASK_DESCRIPTION_MAX,
  TASK_TITLE_MAX,
  type PlanCall,
  type PlanReading,
  type PlanSource,
  type TaskReading,
} from "./plan-reading.ts";

/**
 * ADR-0174: der Arbeitsplan einer Session. Quelle ist allein, was der Agent über sein Plan-Werkzeug
 * meldet (`plan-reading.ts`). Der Hub schreibt jede Änderung als `session.plan_updated` ins Journal
 * (K7); Hub und PWA falten mit derselben Funktion, Snapshot plus Rest des Stroms ergibt das Replay.
 */

export const SessionTask = z.object({
  /** Nummer des Harness, sonst vom Hub vergeben (`t1`, `t2` …); eindeutig in dieser Session. */
  id: z.string().min(1).max(80),
  title: z.string().min(1).max(TASK_TITLE_MAX),
  description: z.string().max(TASK_DESCRIPTION_MAX).optional(),
  status: SessionTaskStatus,
  order: z.number().int().nonnegative(),
  createdAt: z.number(),
  updatedAt: z.number(),
});
export type SessionTask = z.infer<typeof SessionTask>;

export const SessionPlan = z.object({
  sessionId: z.string().min(1),
  title: z.string().max(TASK_TITLE_MAX).optional(),
  tasks: z.array(SessionTask),
  createdAt: z.number(),
  updatedAt: z.number(),
  /** Ereignis, das diesen Stand gesetzt hat — daran erkennt ein Client, welche Ereignisse schon enthalten sind. */
  seq: z.number().int().nonnegative(),
});
export type SessionPlan = z.infer<typeof SessionPlan>;

/** Meldung über `hubctl plan` für Agenten ohne eigenes Plan-Werkzeug: immer der ganze Plan. */
export const PlanReport = z
  .object({
    title: z.string().trim().min(1).max(TASK_TITLE_MAX).optional(),
    tasks: z
      .array(z.object({ title: z.string().trim().min(1).max(TASK_TITLE_MAX), description: z.string().trim().max(TASK_DESCRIPTION_MAX).optional(), status: SessionTaskStatus.default("pending") }).strict())
      .max(200),
  })
  .strict();
export type PlanReport = z.infer<typeof PlanReport>;

/**
 * ADR-0181: einen Punkt abhaken, ohne die ganze Liste neu zu schreiben. Gezählt wird ab 1, wie die Liste es zeigt. Ohne
 * `start` läuft danach der nächste offene Punkt — das ist die Bedeutung der Meldung, der Hub rät nichts.
 */
export const PlanTick = z
  .object({ done: z.array(z.number().int().min(1).max(200)).max(200).default([]), start: z.number().int().min(1).max(200).optional() })
  .strict()
  .refine((step) => step.done.length > 0 || step.start !== undefined, "done oder start angeben");
export type PlanTick = z.infer<typeof PlanTick>;

/** Der Hub erinnert den Agenten an seine Liste; im Verlauf steht nur, dass und warum. */
export const SESSION_PLAN_REMINDER = "session.plan_reminder";

/** Der Stand für Karten und Leisten: vom Hub, nicht aus einem Zwischenspeicher des Clients. */
export interface PlanProgress {
  done: number;
  total: number;
  /** Woran gerade gearbeitet wird. */
  current: string | null;
}

export function planProgress(plan: Pick<SessionPlan, "tasks"> | null | undefined): PlanProgress | null {
  const { done, total } = planCounts(plan?.tasks ?? []);
  return total === 0 ? null : { done, total, current: plan?.tasks.find((task) => task.status === "in_progress")?.title ?? null };
}

const PLAN_MARK = { completed: "x", in_progress: "/", pending: " ", cancelled: "-" } as const satisfies Record<SessionTaskStatus, string>;

/** Die Liste als nummerierter Text — so liest sie der Agent, und mit diesen Nummern hakt er ab. */
export const planList = (tasks: readonly Pick<SessionTask, "status" | "title">[]): string =>
  tasks.map((task, i) => `${i + 1}. [${PLAN_MARK[task.status]}] ${task.title}`).join("\n");

export const SESSION_PLAN_UPDATED = "session.plan_updated";

const PlanUpdated = z.object({
  kind: z.literal(SESSION_PLAN_UPDATED),
  title: SessionPlan.shape.title,
  createdAt: z.number(),
  updatedAt: z.number(),
  tasks: z.array(SessionTask),
  /** Ein großer Plan reist in mehreren Ereignissen (K5); er gilt erst mit dem letzten Teil. */
  part: z.number().int().nonnegative().default(0),
  parts: z.number().int().positive().default(1),
});

/** JSON-fähiger Zwischenstand der Faltung. */
export interface PlanState {
  readonly sessionId: string;
  readonly plan: SessionPlan | null;
  /** Aufrufe von Plan-Werkzeugen, deren Ergebnis noch aussteht. */
  readonly calls: Readonly<Record<string, PlanCall>>;
  /** Zuletzt verarbeitete Ergebnisse einzelner Aufgaben: dieselbe Kennung noch einmal ist eine Wiederholung. */
  readonly applied: readonly string[];
  /** Teile eines Plans, dessen letzter Teil noch fehlt. */
  readonly parts: readonly SessionTask[];
  /** Der jüngste Checkpoint (`checkpoint.ts`). */
  readonly checkpoint: SessionCheckpoint | null;
}

const OPEN_CALLS_MAX = 50;
const APPLIED_MAX = 200;

export function createPlanState(sessionId: string, plan: SessionPlan | null = null, checkpoint: SessionCheckpoint | null = null): PlanState {
  return { sessionId, plan, calls: {}, applied: [], parts: [], checkpoint };
}

export interface PlanCounts {
  total: number;
  done: number;
  running: number;
  open: number;
  /** null ohne zählbare Aufgabe; 100 nur, wenn wirklich alles erledigt ist. */
  percent: number | null;
}

export function planCounts(tasks: readonly Pick<SessionTask, "status">[]): PlanCounts {
  const of = (status: SessionTaskStatus) => tasks.filter((t) => t.status === status).length;
  const [done, running, open] = [of("completed"), of("in_progress"), of("pending")];
  const total = done + running + open;
  const percent = total === 0 ? null : done === total ? 100 : Math.min(99, Math.round((done / total) * 100));
  return { total, done, running, open, percent };
}

const sameTask = (a: SessionTask, b: SessionTask): boolean =>
  a.id === b.id && a.title === b.title && a.description === b.description && a.status === b.status && a.order === b.order;

/** Eine gelesene Aufgabe auf ihre bisherige setzen: Beginn und Beschreibung bleiben, die Zeit wandert nur bei einer Änderung. */
function carry(previous: SessionTask | undefined, next: TaskReading & { id: string }, order: number, now: number): SessionTask {
  const description = next.description ?? previous?.description;
  const task: SessionTask = {
    id: next.id,
    title: next.title,
    ...(description ? { description } : {}),
    status: next.status,
    order,
    createdAt: previous?.createdAt ?? now,
    updatedAt: now,
  };
  return previous && sameTask({ ...previous, order }, task) ? { ...previous, order } : task;
}

/** Listen ohne Nummern: gleicher Titel ist dieselbe Aufgabe, bei Wiederholung in der Reihenfolge des Auftretens. */
function withIds(previous: readonly SessionTask[], tasks: readonly TaskReading[]): (TaskReading & { id: string })[] {
  const native = tasks.map((t) => t.id);
  if (native.every((id) => id !== undefined) && new Set(native).size === tasks.length) return tasks as (TaskReading & { id: string })[];
  const free = new Map<string, string[]>();
  for (const t of previous) free.set(t.title, [...(free.get(t.title) ?? []), t.id]);
  let last = Math.max(0, ...previous.map((t) => Number(/^t(\d+)$/.exec(t.id)?.[1] ?? 0)));
  return tasks.map((t) => ({ ...t, id: free.get(t.title)?.shift() ?? `t${++last}` }));
}

function applyReading(previous: readonly SessionTask[], reading: PlanReading, now: number): SessionTask[] {
  const byId = new Map(previous.map((t) => [t.id, t]));
  if (reading.kind === "list") {
    const read = withIds(previous, reading.tasks);
    if (!reading.merge) return read.map((t, i) => carry(byId.get(t.id), t, i, now));
    const named = new Map(read.map((t) => [t.id, t]));
    const kept = previous.map((t) => (named.has(t.id) ? carry(t, named.get(t.id)!, t.order, now) : t));
    const added = read.filter((t) => !byId.has(t.id));
    return [...kept, ...added.map((t, i) => carry(undefined, t, kept.length + i, now))];
  }
  if (reading.kind === "add") {
    // Eine schon vergebene Nummer neu angelegt: der Harness hat eine neue Liste begonnen (Claude Code nach /clear).
    const kept = byId.has(reading.task.id) ? [] : previous;
    return [...kept, carry(undefined, reading.task, kept.length, now)];
  }
  const target = byId.get(reading.id);
  if (!target) return [...previous];
  if (reading.status === "deleted") return previous.filter((t) => t.id !== reading.id).map((t, order) => ({ ...t, order }));
  const { status = target.status, title = target.title, description } = reading;
  return previous.map((t) => (t.id === reading.id ? carry(t, { id: t.id, title, status, ...(description ? { description } : {}) }, t.order, now) : t));
}

function foldRecorded(state: PlanState, event: PlanSource): PlanState {
  const parsed = PlanUpdated.safeParse(event.payload);
  if (!parsed.success) return state;
  const { part, parts, tasks, title, createdAt, updatedAt } = parsed.data;
  const all = part === 0 ? tasks : [...state.parts, ...tasks];
  if (part + 1 < parts) return { ...state, parts: all };
  // Fehlt ein Teil (gerissene Zeile, Fenster des Clients), ist der Stand unvollständig und gilt nicht.
  if (all.some((t, i) => t.order !== i)) return { ...state, parts: [] };
  return { ...state, parts: [], plan: { sessionId: state.sessionId, ...(title ? { title } : {}), tasks: all, createdAt, updatedAt, seq: event.seq } };
}

function foldTool(state: PlanState, event: PlanSource): PlanState {
  const { payload } = event;
  const callId = event.type === "tool_use" ? payload.id : payload.toolUseId;
  const key = typeof callId === "string" ? callId : null;
  if (key && state.applied.includes(key)) return state;
  const reading = readPlanEvent(event, key ? state.calls[key] : undefined);
  let calls = state.calls;
  if (key && event.type === "tool_use" && isPlanTool(planToolName(payload))) {
    const input = payload.input && typeof payload.input === "object" ? (payload.input as Record<string, unknown>) : {};
    calls = Object.fromEntries([...Object.entries(calls), [key, { tool: planToolName(payload), input }]].slice(-OPEN_CALLS_MAX)) as PlanState["calls"];
  } else if (key && event.type === "tool_result" && key in calls) {
    calls = Object.fromEntries(Object.entries(calls).filter(([id]) => id !== key));
  }
  if (!reading) return calls === state.calls ? state : { ...state, calls };
  const applied = key && reading.kind !== "list" ? [...state.applied, key].slice(-APPLIED_MAX) : state.applied;
  const now = Date.parse(event.ts) || 0;
  const before = state.plan?.tasks ?? [];
  const tasks = applyReading(before, reading, now);
  // Ein Plan ohne eine einzige bisherige Aufgabe ist ein neuer.
  const continued = state.plan !== null && tasks.some((t) => before.some((b) => b.id === t.id && b.createdAt === t.createdAt));
  const title = (reading.kind === "list" ? reading.title : undefined) ?? (continued ? state.plan!.title : undefined);
  if (title === state.plan?.title && tasks.length === before.length && tasks.every((t, i) => sameTask(t, before[i]!))) return { ...state, calls, applied };
  const plan: SessionPlan = {
    sessionId: state.sessionId,
    ...(title ? { title } : {}),
    tasks,
    createdAt: continued ? state.plan!.createdAt : now,
    updatedAt: now,
    seq: event.seq,
  };
  return { ...state, calls, applied, plan };
}

/**
 * Ereignisse in Journal-Reihenfolge falten. Was der Stand schon enthält (`seq`), wird übersprungen — ein
 * wiederholtes Ereignis ändert nichts. Journale von vor ADR-0174 tragen nur die Werkzeug-Aufrufe und
 * ergeben denselben Plan.
 */
export function foldPlan(state: PlanState, events: readonly PlanSource[]): PlanState {
  let next = state;
  for (const event of events) {
    if (event.type === "system" && event.payload.kind === SESSION_CHECKPOINT) {
      const checkpoint = SessionCheckpoint.safeParse({ ...event.payload, at: Date.parse(event.ts), seq: event.seq });
      if (checkpoint.success && event.seq > (next.checkpoint?.seq ?? 0)) next = { ...next, checkpoint: checkpoint.data };
    } else if (event.seq <= (next.plan?.seq ?? 0)) continue;
    else if (event.type === "system") {
      if (event.payload.kind === SESSION_PLAN_UPDATED) next = foldRecorded(next, event);
    } else if (event.type === "tool_use" || event.type === "tool_result") next = foldTool(next, event);
  }
  return next;
}

const bytes = (value: unknown): number => new TextEncoder().encode(JSON.stringify(value)).length;
/** Luft für `kind`, Zeiten, Titel und Teil-Angaben neben den Aufgaben. */
const PART_BYTES = MAX_EVENT_PAYLOAD_BYTES - 1200;

/** Die Nutzlasten von `session.plan_updated` für diesen Stand — jede unter K5, sonst lagerte der Store den Plan aus. */
export function planPayloads(plan: SessionPlan): Record<string, unknown>[] {
  const chunks: SessionTask[][] = [[]];
  let size = 0;
  for (const task of plan.tasks) {
    const cost = bytes(task) + 1;
    if (size + cost > PART_BYTES && chunks.at(-1)!.length > 0) {
      chunks.push([]);
      size = 0;
    }
    chunks.at(-1)!.push(task);
    size += cost;
  }
  return chunks.map((tasks, part) => ({
    kind: SESSION_PLAN_UPDATED,
    ...(plan.title ? { title: plan.title } : {}),
    createdAt: plan.createdAt,
    updatedAt: plan.updatedAt,
    ...(chunks.length > 1 ? { part, parts: chunks.length } : {}),
    tasks,
  }));
}
