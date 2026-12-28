/**
 * EPIC-P112 T112.52 — Gruppe H (recoverAll), ohne extends.
 */
import type { SessionRecord } from "@ancientvoid/contracts";
import { RECOVERY_CONCURRENCY, mapLimit } from "./session-lifecycle-shared.ts";
import { recoverOneSession, type RecoverOutcome } from "./session-recover-one.ts";
import type { SessionRecoverDeps } from "./session-recover-deps.ts";

export type { SessionRecoverDeps } from "./session-recover-deps.ts";

export interface RecoveryResult {
  recovered: number;
  failed: number;
  reaped: string[];
  uncontrolled: number;
  /** BUG-0487: Sessions, deren Wiederherstellung bei der Rückgabe noch läuft. */
  pending: number;
}

/** Löst `true`, wenn `work` innerhalb von `ms` endet, sonst `false` — `work` läuft weiter. */
async function settledWithin(work: Promise<unknown>, ms: number): Promise<boolean> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<false>((resolve) => {
    timer = setTimeout(() => resolve(false), ms);
  });
  try {
    return await Promise.race([work.then(() => true), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

export class SessionRecover {
  private readonly deps: SessionRecoverDeps;
  constructor(deps: SessionRecoverDeps) {
    this.deps = deps;
  }

  /**
   * K7 / BUG-0487: Der Start wartet höchstens `recoveryWaitMs` auf die Sessions. Was bis dahin nicht
   * fertig ist, läuft im Hintergrund weiter: Der Hub lauscht, diese Session bleibt für Prompt und
   * Resume gesperrt, ihr Worker wird nicht als Waise entfernt, und die Schritte nach den Sessions
   * werden für sie nachgeholt, sobald ihre Wiederherstellung endet.
   */
  async recoverAll(): Promise<RecoveryResult> {
    // BUG-0499: Wiederaufnahmen starten erst nach dem Räumschritt — sonst räumte er den frisch gestarteten
    // Worker ab, und bis dahin belegt ein veralteter noch dessen Namen.
    this.deps.recovery.hold();
    try {
      return await this.recoverSessions();
    } finally {
      this.deps.recovery.release();
    }
  }

  private async recoverSessions(): Promise<RecoveryResult> {
    const t0 = performance.now();
    const persisted = this.deps.list();
    const keepWorkers: string[] = [];
    const durations = new Map<string, { adapter: string; ms: number }>();
    const outcomes: RecoverOutcome[] = [];

    // BUG-0050: sessions are independent and `adapter.recover` mostly waits for a process or a
    // handshake — one after the other that was 12–14 s for 25 sessions (K7: < 3 s).
    const all = mapLimit(persisted, RECOVERY_CONCURRENCY, async (record) => {
      const started = performance.now();
      const outcome = await recoverOneSession(this.deps, record, keepWorkers);
      const ms = Math.round(performance.now() - started);
      durations.set(record.id, { adapter: record.adapter, ms });
      outcomes.push(outcome);
      this.deps.logger.debug("session recovered", { sessionId: record.id, adapter: record.adapter, outcome, ms });
      return outcome;
    });
    const count = () => ({
      recovered: outcomes.filter((outcome) => outcome === "recovered").length,
      failed: outcomes.filter((outcome) => outcome === "failed").length,
      uncontrolled: outcomes.filter((outcome) => outcome === "uncontrolled").length,
    });

    if (!(await settledWithin(all, this.deps.recoveryWaitMs))) {
      const late = persisted.filter((record) => !durations.has(record.id));
      this.deps.logger.error("recovery pending — the hub starts without waiting", {
        waitedMs: this.deps.recoveryWaitMs,
        pending: late.map((record) => ({ sessionId: record.id, adapter: record.adapter, status: record.status })),
      });
      // Der Worker einer noch wiederhergestellten Session ist keine Waise.
      const { reaped } = await this.tail(persisted, [...keepWorkers, ...late.map((record) => record.id)]);
      this.deps.metrics?.gauge("recovery_ms", performance.now() - t0);
      void (async () => {
        try {
          await all;
          for (const record of late) {
            const done = durations.get(record.id)!;
            this.deps.logger.warn("recovery finished after the hub started", {
              sessionId: record.id,
              adapter: record.adapter,
              ms: done.ms,
            });
          }
          await this.tail(persisted, keepWorkers);
        } catch (err) {
          this.deps.logger.error("recovery failed after the hub started", {
            err: err instanceof Error ? err.message : String(err),
          });
        }
      })();
      return { ...count(), reaped, pending: late.length };
    }

    // EPIC-P117 T117.11 (K7): die Aufträge der Zweitmeinung ausgleichen — ein Fehler hält den Wiederanlauf nicht auf.
    await this.deps.secondOpinionAusgleich?.().catch((err: unknown) =>
      this.deps.logger.warn("second opinion recovery failed", { err: err instanceof Error ? err.message : String(err) }),
    );
    const sessionsMs = Math.round(performance.now() - t0);
    const { reaped, reconcileMs, healMs, reapMs } = await this.tail(persisted, keepWorkers);
    const elapsed = performance.now() - t0;
    this.deps.metrics?.gauge("recovery_ms", elapsed);
    if (elapsed > this.deps.recoveryBudgetMs) {
      const perAdapter: Record<string, { sessions: number; totalMs: number; maxMs: number }> = {};
      for (const t of durations.values()) {
        const entry = (perAdapter[t.adapter] ??= { sessions: 0, totalMs: 0, maxMs: 0 });
        entry.sessions++;
        entry.totalMs += t.ms;
        entry.maxMs = Math.max(entry.maxMs, t.ms);
      }
      const slowest = [...durations]
        .map(([id, t]) => ({ session: id.slice(0, 8), adapter: t.adapter, ms: t.ms }))
        .sort((a, b) => b.ms - a.ms)
        .slice(0, 5);
      this.deps.logger.warn("recovery exceeded K7 budget", {
        elapsedMs: Math.round(elapsed),
        budgetMs: this.deps.recoveryBudgetMs,
      });
      this.deps.logger.info("recovery detail", { sessionsMs, reconcileMs, healMs, reapMs, perAdapter, slowest });
    }
    return { ...count(), reaped, pending: 0 };
  }

  /** Die Schritte nach den Sessions. Eine noch wiederhergestellte Session wird ausgelassen und
   * nach ihrem Ende nachgeholt (BUG-0487). */
  private async tail(
    persisted: SessionRecord[],
    keepWorkers: string[],
  ): Promise<{ reaped: string[]; reconcileMs: number; healMs: number; reapMs: number }> {
    const ready = (sessionId: string) => this.deps.live.get(sessionId)?.recovering !== true;
    const start = performance.now();
    await this.deps.flow.reconcile();
    const reconcileMs = Math.round(performance.now() - start);
    for (const live of this.deps.live.values()) {
      if (ready(live.record.id)) await this.deps.healWaitingApproval(live, true);
    }
    const healMs = Math.round(performance.now() - start) - reconcileMs;
    for (const sessionId of this.deps.queue.sessionsWithEntries()) {
      if (ready(sessionId)) this.deps.scheduleDrain(sessionId);
    }
    const reapStart = performance.now();
    // BUG-0400: a failed reap leaves workers without an owner — say so instead of "reaped: 0".
    // BUG-0499: nur Veraltetes räumen — nie, was seit dem Start läuft (wiederaufgenommen oder neu angelegt).
    const known = new Set(persisted.map((record) => record.id));
    const keep = [
      ...keepWorkers,
      ...[...this.deps.live.values()].filter((live) => live.handle).map((live) => live.record.id),
      ...this.deps.list().filter((record) => !known.has(record.id)).map((record) => record.id),
    ];
    const reaped = await this.deps.runner.reapOrphans(keep).catch((err: unknown) => {
      this.deps.logger.warn("orphan reap failed", { err: err instanceof Error ? err.message : String(err) });
      return [];
    });
    const reapMs = Math.round(performance.now() - reapStart);
    // EPIC-P117 T117.14: erst nach dem Aufräumen — ein Ziel, dessen Start nie gemeldet wurde, hat jetzt keinen Worker mehr.
    await this.deps.leadRecover(persisted);
    return { reaped, reconcileMs, healMs, reapMs };
  }
}
