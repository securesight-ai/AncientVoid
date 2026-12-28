/**
 * EPIC-P112 T112.49 — Gruppe W (Mirror), ohne extends.
 */
import type { Adapter, EmittedEvent, SessionRecord } from "@ancientvoid/contracts";
import { createPlanState, emptyMetricCounters, foldPlan, metricsState, DEFAULT_HOST_ID, RESUME_SCHEMA_VERSION } from "@ancientvoid/contracts";
import { type LiveSession, originFromPrompt, sessionTitle, activityOf } from "../domain/session-state.ts";
import type { EventLog, SessionCollaborators } from "./ports.ts";

export interface SessionMirrorDeps {
  live: Map<string, LiveSession>;
  store: EventLog;
  collaborators: SessionCollaborators;
  mirrorDataDir: string;
  logger: { info: (msg: string, fields?: Record<string, unknown>) => void };
  createId: () => string;
  get: (sessionId: string) => SessionRecord | undefined;
  persist: (record: SessionRecord) => void;
  emitSystem: (session: LiveSession, kind: string, payload: Record<string, unknown>) => Promise<void>;
  emitEvents: (session: LiveSession, events: EmittedEvent[]) => Promise<void>;
}

export class SessionMirror {
  private readonly deps: SessionMirrorDeps;

  constructor(deps: SessionMirrorDeps) {
    this.deps = deps;
  }

  async create(parsed: { adapter: string; project: string; mirrorNativeSessionId?: string | undefined }, actor?: string): Promise<SessionRecord> {
    const nativeId = parsed.mirrorNativeSessionId;
    if (!nativeId) throw new Error("Spiegel ohne native Session-ID");
    const first = this.deps.collaborators.discovery.readOpenCodeMirrorDelta(this.deps.mirrorDataDir, nativeId, 0);
    if (!first) {
      throw new Error(`Spiegel nicht möglich: keine lesbare opencode-Session „${nativeId}" in ${this.deps.mirrorDataDir}`);
    }
    const now = new Date().toISOString();
    const record: SessionRecord = {
      id: this.deps.createId(),
      adapter: parsed.adapter,
      project: first.info.project ?? parsed.project,
      worktreeSha: null,
      workspaceMode: "unknown",
      workspaceBaseline: null,
      model: null,
      permissionMode: null,
      effort: null,
      status: "idle",
      createdAt: now,
      budgetUsd: null,
      adapterVersion: "0.0.0-mirror",
      lastSeq: 0,
      costUsd: 0,
      updatedAt: now,
      tokensEst: 0,
      metrics: metricsState(emptyMetricCounters()),
      lastActivity: null,
      pinned: false,
      autoResumeOnLimit: false,
      doneAt: null,
      doneBy: null,
      parkReason: null,
      controlMode: "mirror",
      harness: "cli",
      hostId: DEFAULT_HOST_ID,
      nativeSessionId: nativeId,
      resumeVersion: RESUME_SCHEMA_VERSION,
      logOffset: null,
      parentSessionId: null,
      observedAt: now,
      fork: false,
      inputRevision: 0,
      writerClient: null,
      writerLeaseUntil: null,
      archived: false,
      title: first.info.title ?? sessionTitle(nativeId),
      titleSource: "auto",
      originIntent: originFromPrompt(first.info.title ?? ""),
      persistentWorker: false,
    };
    await this.deps.store.initSession(record.id);
    this.deps.persist(record);
    const session: LiveSession = {
      record,
      adapter: null as unknown as Adapter,
      handle: null,
      activities: new Map(),
      abort: new AbortController(),
      subscribers: new Set(),
      workdir: record.project,
      worktreeIsolated: false,
      budgetWarned: false,
    };
    this.deps.live.set(record.id, session);
    await this.deps.emitEvents(session, first.events);
    await this.deps.emitSystem(session, "session.mirror", {
      nativeSessionId: nativeId,
      events: first.events.length,
      actor: actor ?? null,
      read_only: true,
    });
    await this.deps.emitEvents(session, [{ type: "system", summary: "Spiegel steht", payload: { kind: "opencode.mirror_delta", watermark: first.watermark } }]);
    this.deps.logger.info("session mirrored", { sessionId: record.id, nativeSessionId: nativeId });
    return { ...record };
  }

  async refresh(sessionId: string): Promise<void> {
    const record = this.deps.get(sessionId);
    if (!record || record.controlMode !== "mirror" || !record.nativeSessionId) return;
    let session = this.deps.live.get(sessionId);
    if (!session) {
      // after a hub restart the mirror comes back lazily, like stopped runs
      session = {
        record,
        adapter: null as unknown as Adapter,
        handle: null,
        activities: new Map(),
        abort: new AbortController(),
        subscribers: new Set(),
        workdir: record.project,
        worktreeIsolated: false,
        budgetWarned: false,
      };
      this.deps.live.set(sessionId, session);
    }
    const tail = await this.deps.store.replay(sessionId);
    session.plan ??= foldPlan(createPlanState(sessionId), tail); // ADR-0174
    const marker = [...tail].reverse().find((e) => (e.payload as { kind?: string }).kind === "opencode.mirror_delta");
    const since = typeof (marker?.payload as { watermark?: unknown })?.watermark === "number" ? (marker!.payload as { watermark: number }).watermark : 0;
    const delta = this.deps.collaborators.discovery.readOpenCodeMirrorDelta(this.deps.mirrorDataDir, record.nativeSessionId, since);
    if (!delta) {
      await this.deps.emitSystem(session, "session.mirror_lost", { reason: "opencode-Store nicht mehr lesbar" });
      return;
    }
    if (delta.events.length > 0) await this.deps.emitEvents(session, delta.events);
    await this.deps.emitEvents(session, [{ type: "system", summary: "Spiegel aktualisiert", payload: { kind: "opencode.mirror_delta", watermark: delta.watermark } }]);
    const last = tail.at(-1) ?? null;
    record.updatedAt = new Date().toISOString();
    record.lastActivity = last !== null ? activityOf(last) : null;
    this.deps.persist(record);
  }
}
