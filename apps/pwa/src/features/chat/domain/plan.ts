import { createPlanState, foldPlan, planCounts, SESSION_PLAN_UPDATED, type SessionTaskStatus } from "@ancientvoid/contracts";
import type { ChatEvent } from "./transcript.ts";

/**
 * ADR-0180 — die To-do-Liste im Chat. Quelle ist der Plan, den der Hub für jedes Harness gleich faltet
 * (`session.plan_updated`, ADR-0174); der Chat kennt kein Werkzeug und kein Harness.
 */
export interface ChatPlan {
  done: number;
  total: number;
  /** Woran gerade gearbeitet wird; null, wenn nichts läuft. */
  current: string | null;
  tasks: { id: string; title: string; status: SessionTaskStatus }[];
}

/** Null: es gibt nichts zu zeigen — keine Liste, nur ein Schritt, oder eine fertige Liste zu einer früheren Frage. */
export function chatPlanOf(events: readonly ChatEvent[]): ChatPlan | null {
  const ordered = [...events].sort((a, b) => a.seq - b.seq);
  const reports = ordered.filter((event) => event.type === "system" && event.payload.kind === SESSION_PLAN_UPDATED);
  const plan = reports.length > 0 ? foldPlan(createPlanState(""), reports).plan : null;
  if (!plan) return null;
  const { done, total } = planCounts(plan.tasks);
  if (total < 2) return null;
  const asked = ordered.filter((event) => event.type === "user").at(-1)?.seq ?? 0;
  if (done === total && reports.at(-1)!.seq < asked) return null;
  const tasks = plan.tasks.filter((task) => task.status !== "cancelled").map(({ id, title, status }) => ({ id, title, status }));
  return { done, total, current: tasks.find((task) => task.status === "in_progress")?.title ?? null, tasks };
}
