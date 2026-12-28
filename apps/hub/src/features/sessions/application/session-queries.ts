/**
 * EPIC-P112 T112.47 — Gruppe Q (Abfragen), ohne extends (ADR-0146 §3.5).
 * Andere Features lesen Sessions über apps/hub shared/session (T101.21); hier die Use Cases.
 * T112.52: pathExists injiziert (N6 / application-ohne-io).
 */
import {
  BLOB_HASH_PREFIX,
  blobRefToString,
  unsupportedResume,
  type DiscoveredSession,
  type DiscoverySource,
  type NormalizedEvent,
  type RunEstimate,
  type SessionActivity,
  type SessionRecord,
  type SideStatusEndedStory,
  type TurnMetric,
  type UsageQuota,
  type WorkerRunner,
} from "@ancientvoid/contracts";
import { createTokenTally, type SessionTokenTotals, type TokenTally } from "../domain/token-totals.ts";
import type { LiveSession } from "../domain/session-state.ts";
import type { EventLog, SessionCollaborators, SessionRepository, TurnMesswerte, TurnZusammenfassung } from "./ports.ts";
import type { Workplace } from "./workspace-ports.ts";

/** Account-level usage/quota snapshot (ADR-0004) — keyed by adapter id. */
export interface AdapterUsageSnapshot {
  quota: UsageQuota;
  observedAt: string;
}

/** EPIC-P95 (AC-P95-10): der letzte Kontingentstand je Adapter über einen Hub-Neustart hinweg. */
export interface UsageSnapshotStore {
  load(): ReadonlyMap<string, AdapterUsageSnapshot>;
  save(all: ReadonlyMap<string, AdapterUsageSnapshot>): void;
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
  discovery: SessionCollaborators["discovery"];
  pathExists: (path: string) => boolean;
}

export class SessionQueries {
  private readonly deps: SessionQueriesDeps;
  /** EPIC-P117 T117.16: size of each text the store offloaded (K5), read once per hub run; null = unreadable. */
  private readonly blobTextSizes = new Map<string, number | null>();
  /** Zwischenstand der Token-Bilanz je Session; das Journal wächst nur, also reicht der Zuwachs. */
  private readonly tokenStates = new Map<string, { tally: TokenTally; lastSeq: number }>();
  private readonly tokenRuns = new Map<string, Promise<SessionTokenTotals & { lastSeq: number }>>();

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

  /** ADR-0161: beendete Nebenläufe der Session, ältester zuerst — nur einer geladenen Session bekannt. */
  endedActivities(sessionId: string): readonly SideStatusEndedStory[] {
    return this.deps.live.get(sessionId)?.endedActivities ?? [];
  }

  workdirOf(sessionId: string): string | undefined {
    const live = this.deps.live.get(sessionId);
    if (live) return live.workdir;
    const record = this.get(sessionId);
    if (!record) return undefined;
    const worktree = record.worktreeSha !== null && this.deps.worktrees ? this.deps.worktrees.pathFor(sessionId) : null;
    return worktree && this.deps.pathExists(worktree) ? worktree : record.project;
  }

  async tail(sessionId: string, afterSeq: number, limit?: number): Promise<NormalizedEvent[]> {
    return this.deps.store.tail(sessionId, afterSeq, limit);
  }

  /** Die Sitzungsansicht fragt alle 10 s: gezählt wird nur, was seit dem letzten Mal dazukam. */
  tokenTotals(sessionId: string, batchSize?: number): Promise<SessionTokenTotals & { lastSeq: number }> {
    const running = this.tokenRuns.get(sessionId);
    if (running) return running;
    const run = this.countTokens(sessionId, batchSize).finally(() => this.tokenRuns.delete(sessionId));
    this.tokenRuns.set(sessionId, run);
    return run;
  }

  private async countTokens(sessionId: string, batchSize?: number): Promise<SessionTokenTotals & { lastSeq: number }> {
    const state = this.tokenStates.get(sessionId) ?? { tally: createTokenTally(), lastSeq: 0 };
    // Erst ein vollständiger Durchlauf wird gemerkt: nach einem Lesefehler zählt der nächste von vorn.
    this.tokenStates.delete(sessionId);
    for await (const batch of this.deps.store.scan(sessionId, state.lastSeq, batchSize)) {
      state.tally.add(batch);
      state.lastSeq = Math.max(state.lastSeq, batch[batch.length - 1]!.seq);
    }
    if (this.get(sessionId)) this.tokenStates.set(sessionId, state);
    return { ...state.tally.result(), lastSeq: state.lastSeq };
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
    const events = await this.deps.store.replay(sessionId);
    // The journal alone labels a turn (ADR-0155 §6); `record.model` only stands in where the journal has no statement.
    const turns = this.deps.runs.deriveTurnMetrics(events, { sessionId, adapter: record.adapter, model: record.model }, await this.offloadedTextSizes(sessionId, events));
    this.deps.turnMetricStore.replaceSession(sessionId, turns);
  }

  /**
   * EPIC-P117 T117.16 (ADR-0155 §6): the bytes of a turn include prompt and answer texts that the store
   * offloaded. A blob nobody can read leaves the turn without a byte count instead of a guessed one.
   */
  private async offloadedTextSizes(sessionId: string, events: readonly NormalizedEvent[]): Promise<(blobRef: string) => number | null> {
    for (const e of events) {
      if (e.blobRef === null || e.payload.truncated !== true || (e.type !== "user" && e.type !== "assistant")) continue;
      if (this.blobTextSizes.has(e.blobRef)) continue;
      const size = await this.deps.store.readBlob(sessionId, e.blobRef.replace(BLOB_HASH_PREFIX, "")).then(
        (blob) => {
          const text = (JSON.parse(blob.toString("utf8")) as { text?: unknown }).text;
          return typeof text === "string" ? Buffer.byteLength(text, "utf8") : 0;
        },
        () => null,
      );
      this.blobTextSizes.set(e.blobRef, size);
    }
    return (blobRef) => this.blobTextSizes.get(blobRef) ?? null;
  }

  toDiscovered(record: SessionRecord): DiscoveredSession {
    return {
      hubSessionId: record.id,
      project: record.project,
      adapter: record.adapter,
      status: record.status,
      controlMode: unsupportedResume(record.resumeVersion) ? "observed" : record.controlMode,
      harness: record.harness,
      hostId: record.hostId,
      nativeSessionId: record.nativeSessionId,
      resumeVersion: record.resumeVersion,
      observedAt: record.observedAt ?? record.updatedAt,
      unsupportedResume: unsupportedResume(record.resumeVersion),
      fork: record.fork,
      parentSessionId: record.parentSessionId,
      title: record.title,
      preview: record.lastActivity?.text ?? null,
      live: record.status === "working" || record.status === "starting",
    };
  }

  /**
   * Hub rows plus external sources, deduped, paged. Unknown resume versions
   * stay in the list with unsupportedResume (K9), they are not dropped.
   */
  async discover(
    sources: readonly DiscoverySource[] = [],
    cursor = 0,
    limit = 50,
    query: { q?: string; adapter?: string } = {},
  ): Promise<{ items: DiscoveredSession[]; nextCursor: number | null }> {
    const external: DiscoveredSession[] = [];
    for (const source of sources) external.push(...(await source.list()));
    const records = this.list();
    const hubIds = new Set(records.map((record) => record.id));
    const merged = this.deps.discovery
      .dedupeDiscovered([...records.map((record) => this.toDiscovered(record)), ...external])
      .filter(
        (item) =>
          !(item.hubSessionId === null && (item.adapter === "cursor-clip" || item.adapter === "claude-clip")) &&
          !(item.hubSessionId === null && hubIds.has(/\/data\/worktrees\/([0-9a-f-]{36})(?:\/|$)/.exec(item.project)?.[1] ?? "")),
      );
    merged.sort((a, b) => (b.observedAt ?? "").localeCompare(a.observedAt ?? ""));
    return this.deps.discovery.pageDiscovered(this.deps.discovery.filterDiscovered(merged, query), cursor, limit);
  }
}
