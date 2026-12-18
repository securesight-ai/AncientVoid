/**
 * EPIC-P112 T112.52 — Gruppe H (recoverAll), ohne extends.
 */
import { RECOVERY_CONCURRENCY, mapLimit } from "./session-lifecycle-shared.ts";
import { recoverOneSession } from "./session-recover-one.ts";
import type { SessionRecoverDeps } from "./session-recover-deps.ts";

export type { SessionRecoverDeps } from "./session-recover-deps.ts";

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
    // EPIC-P117 T117.11 (K7): die Aufträge der Zweitmeinung ausgleichen — ein Fehler hält den Wiederanlauf nicht auf.
    await this.deps.secondOpinionAusgleich?.().catch((err: unknown) =>
      this.deps.logger.warn("second opinion recovery failed", { err: err instanceof Error ? err.message : String(err) }),
    );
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
    // BUG-0400: a failed reap leaves workers without an owner — say so instead of "reaped: 0".
    const reaped = await this.deps.runner.reapOrphans(keepWorkers).catch((err: unknown) => {
      this.deps.logger.warn("orphan reap failed", { err: err instanceof Error ? err.message : String(err) });
      return [];
    });
    const reapMs = Math.round(performance.now() - reapStart);
    // EPIC-P117 T117.14: erst nach dem Aufräumen — ein Ziel, dessen Start nie gemeldet wurde, hat jetzt keinen Worker mehr.
    await this.deps.leadRecover(persisted);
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
