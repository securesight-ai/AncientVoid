/**
 * EPIC-P101 T101.20 — Gruppe Abfragen (ADR-0146 §3.5).
 * Andere Features lesen Sessions über apps/hub shared/session (T101.21); hier die Use Cases.
 */
import { existsSync } from "node:fs";
import {
  blobRefToString,
  type NormalizedEvent,
  type RunEstimate,
  type SessionActivity,
  type SessionRecord,
  type TurnMetric,
  type UsageQuota,
  type WorkerRunner,
} from "@ancientvoid/contracts";
import { createTokenTally, type SessionTokenTotals } from "../domain/token-totals.ts";
import type { LiveSession } from "../domain/session-state.ts";
import type { EventLog, SessionCollaborators, SessionRepository, TurnMesswerte, TurnZusammenfassung } from "../../../../../../packages/core/src/modules/sessions/application/ports.ts";
import type { Workplace } from "../../../../../../packages/core/src/modules/sessions/application/workspace-ports.ts";

/** Account-level usage/quota snapshot (ADR-0004) — keyed by adapter id. */
export interface AdapterUsageSnapshot {
  quota: UsageQuota;
  observedAt: string;
}

export interface SessionQueriesDeps {
  repo: SessionRepository;
  live: Map<string, LiveSession>;
  runner: WorkerRunner;
  store: EventLog;
  worktrees: Workplace | undefined;
  usageByAdapter: Map<string, AdapterUsageSnapshot>;
  turnMetricStore: TurnMesswerte;
  runs: SessionCollaborators["runs"];
}

export class SessionQueries {
  private readonly deps: SessionQueriesDeps;

  constructor(deps: SessionQueriesDeps) {
    this.deps = deps;
  }

  list(): SessionRecord[] {
    return this.deps.repo.list();
  }

  get(sessionId: string): SessionRecord | undefined {
    return this.deps.repo.get(sessionId);
  }

  require(sessionId: string): SessionRecord {
    const rec = this.get(sessionId);
    if (!rec) throw new Error(`unknown session ${sessionId}`);
    return rec;
  }

  sessionCounts(): { live: number; total: number; byStatus: Record<string, number> } {
    const records = this.list();
    const byStatus: Record<string, number> = {};
    for (const record of records) {
      byStatus[record.status] = (byStatus[record.status] ?? 0) + 1;
    }
    return { live: this.deps.live.size, total: records.length, byStatus };
  }

  async hasLiveWorker(sessionId: string): Promise<boolean> {
    const workers = await this.deps.runner.list();
    return workers.some((worker) => worker.sessionId === sessionId || worker.name === sessionId);
  }

  openActivities(sessionId: string): SessionActivity[] {
    return [...(this.deps.live.get(sessionId)?.activities.values() ?? [])];
  }

  workdirOf(sessionId: string): string | undefined {
    const live = this.deps.live.get(sessionId);
    if (live) return live.workdir;
    const record = this.get(sessionId);
    if (!record) return undefined;
    const worktree = record.worktreeSha !== null && this.deps.worktrees ? this.deps.worktrees.pathFor(sessionId) : null;
    return worktree && existsSync(worktree) ? worktree : record.project;
  }

  async tail(sessionId: string, afterSeq: number, limit?: number): Promise<NormalizedEvent[]> {
    return this.deps.store.tail(sessionId, afterSeq, limit);
  }

  async tokenTotals(sessionId: string, pageSize = 1000): Promise<SessionTokenTotals & { lastSeq: number }> {
    const tally = createTokenTally();
    let after = 0;
    for (;;) {
      const page = await this.deps.store.tail(sessionId, after, pageSize);
      if (page.length === 0) break;
      tally.add(page);
      after = page[page.length - 1]!.seq;
      if (page.length < pageSize) break;
    }
    return { ...tally.result(), lastSeq: after };
  }

  async readBlob(sessionId: string, hash: string): Promise<Buffer> {
    return this.deps.store.readBlob(sessionId, hash);
  }

  async writeBlobRef(sessionId: string, data: string | Uint8Array): Promise<string> {
    return blobRefToString(await this.deps.store.writeBlob(sessionId, data));
  }

  getAdapterUsage(adapterId: string): AdapterUsageSnapshot | null {
    return this.deps.usageByAdapter.get(adapterId) ?? null;
  }

  runEstimate(sessionId: string): RunEstimate | null {
    const record = this.deps.live.get(sessionId)?.record ?? this.list().find((r) => r.id === sessionId);
    return record ? this.deps.turnMetricStore.estimate(record.adapter, record.model, sessionId) : null;
  }

  turnMetrics(sessionId: string): TurnMetric[] {
    return this.deps.turnMetricStore.listBySession(sessionId);
  }

  turnMetricsSummary(): TurnZusammenfassung[] {
    return this.deps.turnMetricStore.summary();
  }

  async backfillTurnMetrics(): Promise<number> {
    let rebuilt = 0;
    for (const record of this.list()) {
      if (this.deps.turnMetricStore.hasSession(record.id)) continue;
      await this.recordTurnMetrics(record.id);
      if (this.deps.turnMetricStore.hasSession(record.id)) rebuilt++;
    }
    return rebuilt;
  }

  /** Rebuilds one session's turn measurements from its event stream (idempotent). */
  async recordTurnMetrics(sessionId: string): Promise<void> {
    const record = this.deps.live.get(sessionId)?.record ?? this.list().find((r) => r.id === sessionId);
    if (!record) return;
    const turns = this.deps.runs.deriveTurnMetrics(await this.deps.store.replay(sessionId), {
      sessionId,
      adapter: record.adapter,
      model: record.model,
    });
    this.deps.turnMetricStore.replaceSession(sessionId, turns);
  }
}
