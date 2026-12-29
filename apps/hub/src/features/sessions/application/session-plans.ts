/**
 * ADR-0174: der Arbeitsplan jeder Session. Quelle sind die Meldungen des Agenten; der Hub faltet sie
 * (`foldPlan`) und schreibt jeden neuen Stand im selben Append ins Journal. Er errät keinen Fortschritt.
 */
import {
  createPlanState,
  foldPlan,
  planCounts,
  planList,
  planProgress,
  SessionCheckpoint,
  SessionPlan,
  type Ack,
  type CheckpointReport,
  type EmittedEvent,
  type NormalizedEvent,
  type PlanProgress,
  type PlanReport,
  type PlanState,
  type PlanTick,
  type SessionSnapshot,
} from "@ancientvoid/contracts";
import { checkpointEvent, completesPlan, planEvents, withoutLoss } from "../domain/session-plan.ts";
import type { LiveSession } from "../domain/session-state.ts";
import type { EventLog } from "./ports.ts";

interface Host {
  store: Pick<EventLog, "loadSnapshot" | "scan">;
  session(id: string): LiveSession | undefined;
  emit(session: LiveSession, events: EmittedEvent[]): Promise<void>;
}

export interface SessionPlanView {
  plan: SessionPlan | null;
  checkpoint: SessionCheckpoint | null;
}

/** Ein Schritt in der bestehenden Liste; ein Satz, wenn er nicht geht. */
function stepped(plan: SessionPlan | null, { done, start }: PlanTick): PlanReport | string {
  if (!plan?.tasks.length) return "Es gibt noch keine Liste. Leg sie zuerst mit allen Punkten an.";
  const wrong = [...done, ...(start === undefined ? [] : [start])].find((n) => n > plan.tasks.length);
  if (wrong !== undefined) return `Punkt ${wrong} gibt es nicht, die Liste hat ${plan.tasks.length}:\n${planList(plan.tasks)}`;
  const tasks = plan.tasks.map(({ title, description, status }, i) => ({ title, ...(description ? { description } : {}), status: done.includes(i + 1) ? ("completed" as const) : status }));
  const next = start !== undefined ? tasks[start - 1] : tasks.some((task) => task.status === "in_progress") ? undefined : tasks.find((task) => task.status === "pending");
  if (next) next.status = "in_progress";
  return { ...(plan.title ? { title: plan.title } : {}), tasks };
}

const REPORTS_WHILE = ["working", "idle", "waiting_approval"];

export class SessionPlans {
  private readonly host: Host;
  constructor(host: Host) { this.host = host; }

  /**
   * Neue Ereignisse mitlesen und die Folge-Ereignisse liefern. Synchron: der Stand wächst in der Reihenfolge
   * der `seq`, auch wenn mehrere Emits gleichzeitig schreiben. Ist der Stand einer alten Session noch nicht
   * geladen, bleibt es dabei — `ensure` liest dann das Journal samt diesen Ereignissen.
   */
  follow(session: LiveSession, events: readonly NormalizedEvent[], stamp: (event: EmittedEvent) => NormalizedEvent): NormalizedEvent[] {
    if (session.plan === undefined && events[0]?.seq === 1) session.plan = createPlanState(session.record.id);
    if (session.plan === undefined) return [];
    const before = session.plan.plan;
    session.plan = foldPlan(session.plan, events);
    const { plan } = session.plan;
    if (plan === null || plan === before) return [];
    const added = [...planEvents(plan), ...(completesPlan(before, plan) ? [checkpointEvent(plan, { reason: "plan_completed" })] : [])].map(stamp);
    session.plan = foldPlan(session.plan, added);
    return added;
  }

  /** Vor jedem Wieder-Öffnen: der Agent setzt auf dem Plan fort, den das Journal kennt. */
  async ensure(session: LiveSession): Promise<void> {
    if (session.plan !== undefined) return;
    const state = await this.load(session.record.id);
    session.plan ??= state;
  }

  async view(sessionId: string): Promise<SessionPlanView> {
    const session = this.host.session(sessionId);
    if (session) await this.ensure(session);
    const { plan, checkpoint } = session?.plan ?? (await this.load(sessionId));
    return { plan, checkpoint };
  }

  /** Snapshot plus Rest des Stroms; ohne lesbaren Snapshot das ganze Journal (K7). */
  private async load(sessionId: string): Promise<PlanState> {
    const snapshot = await this.host.store.loadSnapshot<SessionSnapshot>(sessionId);
    const plan = SessionPlan.nullable().safeParse(snapshot?.plan);
    const checkpoint = SessionCheckpoint.nullable().safeParse(snapshot?.checkpoint);
    const known = plan.success && checkpoint.success;
    let state = known ? createPlanState(sessionId, plan.data, checkpoint.data) : createPlanState(sessionId);
    for await (const batch of this.host.store.scan(sessionId, known ? (snapshot?.lastSeq ?? 0) : 0)) state = foldPlan(state, batch);
    return state;
  }

  /** Für die Liste der Sitzungen: sofort aus dem Speicher; ein noch nicht gelesener Stand wird nebenher geladen. */
  progress(sessionId: string): PlanProgress | null {
    const session = this.host.session(sessionId);
    if (session && session.plan === undefined) void this.ensure(session).catch(() => undefined);
    return planProgress(session?.plan?.plan);
  }

  /** Meldeweg für Agenten ohne eigenes Plan-Werkzeug: die ganze Liste oder ein Schritt darin (ADR-0181). */
  async report(sessionId: string, report: PlanReport | PlanTick): Promise<Ack> {
    const session = await this.open(sessionId);
    if (!session) return { ok: false, detail: "Session nimmt keinen Plan an." };
    const known = session.plan?.plan ?? null;
    const next = "tasks" in report ? withoutLoss(known?.tasks ?? [], report) : stepped(known, report);
    if (typeof next === "string") return { ok: false, detail: next };
    if (next.tasks.some(({ title }) => /^<.*>$/.test(title))) return { ok: false, detail: "Das sind Platzhalter. Schreib statt <…> die echten Punkte deiner Aufgabe." };
    const { done, total, running } = planCounts(next.tasks);
    const todos = next.tasks.map(({ title, ...rest }) => ({ content: title, ...rest }));
    await this.host.emit(session, [
      {
        type: "tool_use",
        summary: `Plan: ${done}/${total} erledigt`,
        payload: { name: "todowrite", input: { todos, ...(next.title ? { title: next.title } : {}) }, source: "session.report" },
      },
    ]);
    const hint = running > 1 ? `\n${running} Punkte stehen auf „läuft“. Hake mit --done ab, was fertig ist; nur einer läuft.` : "";
    return { ok: true, detail: `${planList(next.tasks)}${hint}` };
  }

  async checkpoint(sessionId: string, report: Pick<SessionCheckpoint, "reason"> & Partial<CheckpointReport>): Promise<Ack> {
    const session = await this.open(sessionId);
    if (!session) return { ok: false, detail: "Session nimmt keinen Checkpoint an." };
    await this.host.emit(session, [checkpointEvent(session.plan?.plan ?? null, report)]);
    return { ok: true };
  }

  private async open(sessionId: string): Promise<LiveSession | null> {
    const session = this.host.session(sessionId);
    if (!session || !REPORTS_WHILE.includes(session.record.status)) return null;
    await this.ensure(session);
    return session;
  }
}
