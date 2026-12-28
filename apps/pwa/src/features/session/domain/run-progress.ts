import { createPlanState, foldPlan, planCounts, type PlanCounts } from "@ancientvoid/contracts";
import type { SessionEvent } from "./session-event.ts";

/**
 * How far the current turn is — only from the agent's own plan. An LLM turn
 * reports no percentage; the plan it writes is the one honest signal (every
 * harness's shape is read in one place, ADR-0174). Without a plan update in
 * this turn there is no percent, only elapsed time; the session's plan as such
 * stands next to it (`SessionPlanPanel`).
 */
export interface RunProgress {
  source: "todos" | "none";
  done: number;
  total: number;
  percent: number | null;
  elapsedMs: number;
  /** BUG-0062: measured plan velocity — remaining items over the rate of
   * the last two snapshots with different done counts. Independent of
   * `now`, so a stale plan cannot inflate it; null without two progress
   * snapshots (no guess) or when everything is done. */
  etaMs: number | null;
  /** 2026-10-26: without a plan there is no honest total ETA — the honest
   * fallback is how long a turn takes in THIS session, so the strip can
   * say "Zug meist ~N min" instead of nothing. Null with fewer than two
   * finished turns (one duration is no statistics). */
  medianTurnMs: number | null;
  turnCount: number;
}

/** Each plan the turn wrote, with its own timestamp — the ETA measures plan velocity from these, never from `now` (BUG-0062). */
function planSteps(before: readonly SessionEvent[], turn: readonly SessionEvent[]): (PlanCounts & { ts: number })[] {
  let state = foldPlan(createPlanState(""), before);
  const steps: (PlanCounts & { ts: number })[] = [];
  for (const event of turn) {
    const next = foldPlan(state, [event]);
    if (next.plan && next.plan !== state.plan) steps.push({ ts: Date.parse(event.ts), ...planCounts(next.plan.tasks) });
    state = next;
  }
  return steps.filter((s) => s.total > 0);
}

/** Finished-turn durations across the WHOLE session (prompt → turn_end),
 * not just the running one — the "how long does a turn take here" signal
 * for turns without a plan. Sub-second durations are startup noise. */
function turnDurationsMs(events: readonly SessionEvent[]): number[] {
  const durations: number[] = [];
  let promptTs: number | null = null;
  for (const e of events) {
    const kind = (e.payload as { kind?: unknown }).kind;
    if (kind === "session.prompt" || kind === "session.resumed") promptTs = Date.parse(e.ts);
    else if (kind === "session.turn_end" && promptTs !== null) {
      const span = Date.parse(e.ts) - promptTs;
      if (span >= 1000 && e.payload.reason !== "interrupted" && e.payload.reason !== "error") durations.push(span);
      promptTs = null;
    }
  }
  return durations;
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : Math.round((sorted[mid - 1]! + sorted[mid]!) / 2);
}

export function runProgress(events: readonly SessionEvent[], status: string, now = Date.now()): RunProgress | null {
  if (status !== "working" && status !== "waiting_approval") return null;
  let start = 0;
  for (let i = events.length - 1; i >= 0; i--) {
    if (["session.prompt", "session.resumed"].includes(String(events[i]!.payload.kind))) {
      start = i;
      break;
    }
  }
  const turn = events.slice(start);
  const startedAt = turn[0] ? Date.parse(turn[0].ts) : now;
  const elapsedMs = Math.max(0, now - startedAt);
  const snapshots = planSteps(events.slice(0, start), turn);
  const last = snapshots.at(-1);
  if (status === "waiting_approval" && !last) return null;
  const turnDurations = turnDurationsMs(events);
  if (!last)
    return {
      source: "none",
      done: 0,
      total: 0,
      percent: null,
      elapsedMs,
      etaMs: null,
      medianTurnMs: turnDurations.length >= 2 ? median(turnDurations) : null,
      turnCount: turnDurations.length,
    };
  const { done, total, percent } = last;
  // BUG-0062: the old `elapsed·(1-r)/r` grew whenever the agent didn't
  // rewrite its plan for a while (r frozen, elapsed climbing — 25 min
  // became "noch ca. 2 h" on a real turn). The honest signal is how fast
  // completed-items actually accumulated between snapshots: velocity
  // from the last pair with different done counts, ETA = remaining /
  // velocity. Fewer than two progress snapshots → no ETA at all, rather
  // than a guess that pretends to know.
  let etaMs: number | null = null;
  if (status === "working" && done < total) {
    for (let i = snapshots.length - 1; i > 0 && etaMs === null; i--) {
      const prev = snapshots[i - 1]!;
      const cur = snapshots[i]!;
      const gained = cur.done - prev.done;
      const span = cur.ts - prev.ts;
      // Sub-second spans (two snapshots emitted back to back) say nothing
      // about real per-item duration — keep looking for an older pair.
      if (gained > 0 && span >= 1000) etaMs = Math.round(((total - done) * span) / gained);
    }
  }
  return {
    source: "todos",
    done,
    total,
    percent,
    elapsedMs,
    etaMs,
    medianTurnMs: turnDurations.length >= 2 ? median(turnDurations) : null,
    turnCount: turnDurations.length,
  };
}
