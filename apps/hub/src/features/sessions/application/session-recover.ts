/**
 * EPIC-P112 T112.52 — Gruppe H (recoverAll), ohne extends.
 */
import type {
  HubLogger,
  HubMetrics,
  SessionRecord,
  AdapterContext,
  SessionStatus,
} from "@ancientvoid/contracts";
import type {
  AdapterPort,
  EventLog,
  WorkerPort,
  SessionCollaborators,
} from "./ports.ts";
import type { SessionQueue } from "../domain/session-queue.ts";
import { type LiveSession } from "../domain/session-state.ts";
import { RECOVERY_CONCURRENCY, mapLimit } from "./session-lifecycle-shared.ts";
import type { SessionInterruption } from "./session-interruption.ts";
import type { SessionRecovery } from "./session-recovery.ts";
import type { ApprovalFlow } from "./approval-flow.ts";
import type {
  Workplace,
  WorkspaceDienste,
  WorkspaceLaufzeit,
} from "./workspace-ports.ts";
import { recoverOneSession } from "./session-recover-one.ts";

export interface SessionRecoverDeps {
  live: Map<string, LiveSession>;
  queue: SessionQueue;
  uncertainQueue: Set<string>;
  store: EventLog;
  registry: AdapterPort;
  worktrees: Workplace | undefined;
  workspaceServices: WorkspaceDienste;
  collaborators: SessionCollaborators;
  workspaces: WorkspaceLaufzeit;
  interruption: SessionInterruption;
  recovery: SessionRecovery;
  autoResumeInterrupted: boolean;
  metrics: HubMetrics | undefined;
  logger: HubLogger;
  recoveryBudgetMs: number;
  runner: WorkerPort;
  flow: ApprovalFlow;
  makeContext: (session: LiveSession) => AdapterContext;
  setStatus: (session: LiveSession, status: SessionStatus) => Promise<void>;
  emitSystem: (
    session: LiveSession,
    kind: string,
    payload: Record<string, unknown>,
  ) => Promise<void>;
  list: () => SessionRecord[];
  hasSeenInput: (sessionId: string, inputId: string) => boolean;
  dropOrphanedTools: (session: LiveSession) => Promise<void>;
  healWaitingApproval: (
    session: LiveSession,
    afterRestart: boolean,
  ) => Promise<void>;
  endActivity: (
    sessionId: string,
    id: string,
    code?: number,
  ) => Promise<boolean>;
  scheduleDrain: (sessionId: string) => void;
  persist: (record: SessionRecord) => void;
}

export class SessionRecover {
  private readonly deps: SessionRecoverDeps;
  constructor(deps: SessionRecoverDeps) {
    this.deps = deps;
  }

  async recoverAll(): Promise<{
    recovered: number;
    failed: number;
    reaped: string[];
    uncontrolled: number;
  }> {
    const t0 = performance.now();
    const persisted = this.deps.list();
    const keepWorkers: string[] = [];
    let recovered = 0;
    let failed = 0;
    let uncontrolled = 0;

    // BUG-0050: sessions are independent and `adapter.recover` mostly waits for a process or a
    // handshake — one after the other that was 12–14 s for 25 sessions (K7: < 3 s).
    const timings: { id: string; adapter: string; ms: number }[] = [];
    const outcomes = await mapLimit(
      persisted,
      RECOVERY_CONCURRENCY,
      async (record) => {
        const started = performance.now();
        const outcome = await recoverOneSession(this.deps, record, keepWorkers);
        timings.push({
          id: record.id,
          adapter: record.adapter,
          ms: Math.round(performance.now() - started),
        });
        return outcome;
      },
    );
    for (const outcome of outcomes) {
      if (outcome === "recovered") recovered++;
      else if (outcome === "failed") failed++;
      else uncontrolled++;
    }
    const sessionsMs = Math.round(performance.now() - t0);

    const tailStart = performance.now();
    await this.deps.flow.reconcile();
    const reconcileMs = Math.round(performance.now() - tailStart);
    for (const live of this.deps.live.values())
      await this.deps.healWaitingApproval(live, true);
    const healMs = Math.round(performance.now() - tailStart) - reconcileMs;
    for (const sessionId of this.deps.queue.sessionsWithEntries())
      this.deps.scheduleDrain(sessionId);
    const reapStart = performance.now();
    const reaped = await this.deps.runner
      .reapOrphans(keepWorkers)
      .catch(() => []);
    const reapMs = Math.round(performance.now() - reapStart);
    const elapsed = performance.now() - t0;
    this.deps.metrics?.gauge("recovery_ms", elapsed);
    if (elapsed > this.deps.recoveryBudgetMs) {
      const perAdapter: Record<
        string,
        { sessions: number; totalMs: number; maxMs: number }
      > = {};
      for (const t of timings) {
        const entry = (perAdapter[t.adapter] ??= {
          sessions: 0,
          totalMs: 0,
          maxMs: 0,
        });
        entry.sessions++;
        entry.totalMs += t.ms;
        entry.maxMs = Math.max(entry.maxMs, t.ms);
      }
      const slowest = [...timings]
        .sort((a, b) => b.ms - a.ms)
        .slice(0, 5)
        .map((t) => ({
          session: t.id.slice(0, 8),
          adapter: t.adapter,
          ms: t.ms,
        }));
      this.deps.logger.warn("recovery exceeded K7 budget", {
        elapsedMs: Math.round(elapsed),
        budgetMs: this.deps.recoveryBudgetMs,
      });
      this.deps.logger.info("recovery detail", {
        sessionsMs,
        reconcileMs,
        healMs,
        reapMs,
        perAdapter,
        slowest,
      });
    }
    return { recovered, failed, reaped, uncontrolled };
  }
}
