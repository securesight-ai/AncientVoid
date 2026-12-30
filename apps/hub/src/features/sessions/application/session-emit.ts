/**
 * EPIC-P112 T112.52 — Gruppe E (Emit/Projektion): Events schreiben, Status, Snapshots.
 */
import type {
  EmittedEvent,
  HubLogger,
  HubMetrics,
  NormalizedEvent,
  SessionMetricsState,
  SessionRecord,
  SessionSnapshot,
  SessionStatus,
} from "@ancientvoid/contracts";
import { countMetrics, metricsState } from "@ancientvoid/contracts";
import type { BudgetGuard } from "../domain/budget-guard.ts";
import { activityOf, type LiveSession, VALID_TRANSITIONS } from "../domain/session-state.ts";
import { foldLeadStand } from "../domain/session-links.ts";
import type {
  AccessHinweise,
  ArtifactSammler,
  EventLog,
  EventRedactor,
  SessionRepository,
} from "./ports.ts";
import type { ApprovalGate, OperationsJournal, WorktreeBasis } from "./workspace-ports.ts";
import type { AdapterUsageSnapshot, UsageSnapshotStore } from "./session-queries.ts";
import type { SessionArtifacts } from "./session-artifacts.ts";
import type { SessionTitles } from "./session-titles.ts";
import type { SessionNotifications } from "./session-notifications.ts";
import type { PlanGuard } from "./plan-guard.ts";
import type { ReviewTimer } from "./review-timer.ts";
import type { SessionPlans } from "./session-plans.ts";
import type { SessionRules } from "./session-rules.ts";

export interface SessionEmitDeps {
  store: EventLog;
  repo: SessionRepository;
  logger: HubLogger;
  metrics: HubMetrics | undefined;
  redactEvent: EventRedactor;
  rules: SessionRules;
  plans: SessionPlans;
  planGuard: PlanGuard;
  /** ADR-0194: liest mit, um nach einem unbeantworteten Review-Angebot den Timer zu stellen. */
  reviewTimer?: Pick<ReviewTimer, "observe">;
  accessNotices: AccessHinweise | undefined;
  usageByAdapter: Map<string, AdapterUsageSnapshot>;
  usageSnapshots: UsageSnapshotStore | undefined;
  artifacts: ArtifactSammler | undefined;
  budget: BudgetGuard;
  operationStore: OperationsJournal;
  workspaceApprovals: ApprovalGate | undefined;
  approvals: ApprovalGate | undefined;
  notificationsUC: SessionNotifications;
  artifactsUC: SessionArtifacts;
  titlesUC: SessionTitles;
  recordTurnMetrics: (sessionId: string) => Promise<void>;
  failWorkspace: (
    session: LiveSession,
    manifestHash: string | null,
    baseSha: string,
    failure: { step: string; kind: string; exitCode?: number; detail?: string; logBlobRef: string | null },
  ) => Promise<void>;
  gebeInferenzFrei: (session: LiveSession) => void;
  scheduleDrain: (sessionId: string) => void;
}

export class SessionEmit {
  private readonly deps: SessionEmitDeps;

  constructor(deps: SessionEmitDeps) {
    this.deps = deps;
  }

  /**
   * AI-P0-5 / BUG-0003 follow-up: a failed store.append() used to be a bare
   * console.error plus a raw `session.record.status = "error"` mutation —
   * never persisted, never visible in the event stream, and the seq that
   * emitEvents() had already assigned was gone for good either way. That's
   * exactly the silent drop AGENTS.md rule 6 ("Fail loud") exists to rule
   * out. This makes the failure visible on both channels a subscriber or
   * API client can actually observe:
   *   - status: a real setStatus() call (validated transition, persisted
   *     to SQLite, snapshot saved) instead of an in-memory-only mutation.
   *   - stream: a best-effort follow-up "error" event. Most append
   *     failures are one-off (e.g. a transient EventStore race), so a
   *     second attempt usually lands; if it doesn't, that failure is
   *     logged too and swallowed rather than looping.
   */
  async handleEmitFailure(session: LiveSession, failedEvent: EmittedEvent, err: unknown): Promise<void> {
    const message = err instanceof Error ? err.message : String(err);
    this.deps.logger.error("event append failed", { sessionId: session.record.id, err: message });

    try {
      await this.setStatus(session, "error");
    } catch (statusErr) {
      // Late emission after shutdown/cleanup (session already "stopped",
      // no transition to "error" allowed) must never crash the daemon.
      this.deps.logger.error("could not persist error status", {
        sessionId: session.record.id,
        err: statusErr instanceof Error ? statusErr.message : String(statusErr),
      });
    }

    try {
      await this.emitEvents(session, [
        {
          type: "error",
          summary: `event append failed: ${message.slice(0, 150)}`,
          payload: { originalType: failedEvent.type, reason: message },
        },
      ]);
    } catch (retryErr) {
      this.deps.logger.error("could not surface append failure as an event", {
        sessionId: session.record.id,
        err: retryErr instanceof Error ? retryErr.message : String(retryErr),
      });
    }
  }

  async emitEvents(session: LiveSession, emitted: EmittedEvent[]): Promise<void> {
    // BUG-0320: redact before anything is derived from the event (card text, title, notification).
    // EPIC-P97: looks at the events as they came in — a stored copy is already redacted.
    const noticed = this.deps.accessNotices
      ? [...emitted, ...this.deps.accessNotices.for(session.record.id, emitted)]
      : emitted;
    const stamp = (e: EmittedEvent): NormalizedEvent => this.deps.redactEvent({
      seq: ++session.record.lastSeq,
      ts: e.ts ?? new Date().toISOString(),
      sessionId: session.record.id,
      type: e.type,
      summary: e.summary.slice(0, 200),
      payload: e.payload ?? {},
      blobRef: e.blobRef ?? null,
      ...(e.tokensEst !== undefined ? { tokensEst: e.tokensEst } : {}),
      ...(e.costUsd !== undefined ? { costUsd: e.costUsd } : {}),
      ...(e.tokensSource !== undefined ? { tokensSource: e.tokensSource } : {}),
      ...(e.costSource !== undefined ? { costSource: e.costSource } : {}),
      ...(e.usageQuota !== undefined ? { usageQuota: e.usageQuota } : {}),
    } satisfies NormalizedEvent);
    const events = this.deps.planGuard.receipts(session, noticed).map(stamp);
    // ADR-0174: der neue Planstand kommt in denselben Append wie seine Quelle — vor K5, das große Aufrufe auslagert.
    events.push(...this.deps.plans.follow(session, events, stamp));
    this.deps.planGuard.observe(session, events);
    this.deps.reviewTimer?.observe(session, events);
    // ADR-0003: costUsd is per-event, not cumulative — the hub sums it.
    let sawCost = false;
    for (const e of events) {
      if (e.costUsd !== undefined) {
        session.record.costUsd += e.costUsd;
        sawCost = true;
      }
      // ADR-0006: same per-event/summed pattern as costUsd, applied to the
      // tokensEst field that already existed on the event contract but was
      // never aggregated onto the session record.
      if (e.tokensEst !== undefined) session.record.tokensEst += e.tokensEst;
      // T7.7: per-turn evidence — "no number" stays visibly unknown.
      session.record.metrics = metricsState(countMetrics((session.record.metrics as SessionMetricsState).counters, e));
      // T8.1: the card shows what happened last, in words.
      const act = activityOf(e);
      if (act) session.record.lastActivity = act;
      // EPIC-P92: Signale des laufenden Zugs für die Ergebnis-Suche am Zugende.
      if (this.deps.artifacts) this.deps.artifactsUC.noteArtifactSignal(session, e);
      const native = (e.payload as { nativeSessionId?: unknown }).nativeSessionId;
      if (typeof native === "string" && native.length > 0) session.record.nativeSessionId = native;
      // ADR-0004: usageQuota is account-level, NEVER summed and NEVER
      // written onto SessionRecord — only the latest snapshot per adapter
      // id, overwriting regardless of which session observed it (it's the
      // same account state either way).
      if (e.usageQuota !== undefined) {
        this.deps.usageByAdapter.set(session.record.adapter, {
          quota: e.usageQuota,
          observedAt: new Date().toISOString(),
        });
        this.deps.usageSnapshots?.save(this.deps.usageByAdapter);
      }
    }
    session.record.updatedAt = new Date().toISOString();
    const enforced = await this.deps.store.append(session.record.id, events).catch((err: unknown) => {
      delete session.plan; // nicht gespeichert ist nicht geschehen: der nächste Blick liest das Journal
      throw err;
    });
    this.deps.metrics?.inc("events_appended", enforced.length);
    this.deps.rules.note(session, events);
    if (session.lead !== undefined) session.lead = foldLeadStand(session.lead, enforced); // EPIC-P117 T117.14: die Führung folgt dem Journal
    // BUG-0430: Kosten rechnet der Wiederanlauf nicht aus dem Journal nach, sie sind sofort gesichert.
    if (sawCost) this.persist(session.record);
    else this.deps.repo.persistProgress(session.record);
    for (const sub of session.subscribers) {
      try {
        sub(enforced);
      } catch {
        // a slow/broken subscriber never blocks the stream
      }
    }
    this.deps.notificationsUC.recordNotifications(session, enforced);
    // EPIC-P21 T21.3: a finished turn becomes a measurement (derived from the stream, K7).
    if (enforced.some((e) => e.type === "system" && (e.payload as { kind?: unknown }).kind === "session.turn_end")) {
      void this.deps.recordTurnMetrics(session.record.id).catch((err) =>
        this.deps.logger.warn("turn metrics not recorded", {
          sessionId: session.record.id,
          err: err instanceof Error ? err.message : String(err),
        }),
      );
      // EPIC-P92 (ADR-0130): nach dem Zugende suchen — das Zugende selbst wartet nicht darauf.
      if (this.deps.artifacts) {
        void this.deps.artifactsUC.collectArtifactsAfterTurn(session).catch((err) =>
          this.deps.logger.warn("artifacts not collected", {
            sessionId: session.record.id,
            err: err instanceof Error ? err.message : String(err),
          }),
        );
      }
    }
    this.deps.titlesUC.maybeTitleWithModel(session, enforced);
    // BUG-0048: the provider moved on — "Freigabe nötig" without an open request is stale.
    if (
      session.record.status === "waiting_approval" &&
      enforced.some((e) => ["assistant", "tool_use", "tool_result", "thinking"].includes(e.type))
    ) {
      void this.healWaitingApproval(session, false).catch((err) =>
        this.deps.logger.warn("waiting_approval heal failed", {
          sessionId: session.record.id,
          err: err instanceof Error ? err.message : String(err),
        }),
      );
    }
    // T2.7: after this event's own subscriber notification, not before —
    // checkBudget/checkDailyCap recurse back into this method for their
    // own park/warning events, which must reach subscribers in their real
    // temporal order (the event that crossed the threshold, then the park
    // that followed), not the other way around. Safe against runaway
    // recursion: a just-parked session is terminal and neither check
    // re-fires for it.
    if (sawCost) {
      await this.deps.budget.check(session);
      await this.deps.budget.checkDailyCap();
    }
  }

  /**
   * BUG-0048: "waiting_approval" is only true while a tool request is open. A hub restart in the
   * middle of one (the bridge's answer never arrived) or a request that timed out meanwhile left
   * it standing — the overview then showed "Braucht dich" with nothing to decide.
   */
  async healWaitingApproval(session: LiveSession, afterRestart: boolean): Promise<void> {
    if (session.record.status !== "waiting_approval") return;
    if (this.deps.operationStore.list(["pending"], session.record.id).some((o) => o.kind === "tool.permission")) return;
    // EPIC-P29: Warten auf eine Manifest-Freigabe ist echtes Warten — kein
    // Tool-Rest, der "geheilt" werden dürfte. Abgelehnt/abgelaufen wird
    // laut fehlerhaft; entschieden (approved) gehört der Operation.
    const wsApproval = (this.deps.workspaceApprovals ?? this.deps.approvals)?.list().find(
      (a) => a.sessionId === session.record.id && a.action === "workspace.setup",
    );
    if (wsApproval) {
      if (wsApproval.status === "pending") return;
      if (wsApproval.status === "rejected" || wsApproval.status === "timed_out") {
        await this.deps.failWorkspace(
          session,
          session.workspace?.manifestHash ?? null,
          session.workspace?.baseSha ?? session.record.worktreeSha ?? "",
          {
            step: "approval",
            kind: "unknown",
            detail: `Manifest-Freigabe ${wsApproval.status === "rejected" ? "abgelehnt" : "abgelaufen"}`,
            logBlobRef: null,
          },
        );
      }
      return;
    }
    // After a restart no turn is known to be running unless the worker was adopted.
    const idle = afterRestart && (session.adopted === false || !session.handle);
    await this.setStatus(session, idle ? "idle" : "working");
  }

  /**
   * EPIC-P67 / ADR-0088 Stufe 1: die Basiswahl sichtbar machen. Skip/Fetch-
   * Fehler werden als Event laut benannt (Regel 6, K10) — ein Erfolg auf
   * `origin/<Hauptbranch>` braucht keins: die Basis-SHA steht im Record
   * (`worktreeSha`) und belegt sie. `off` ist Nutzerauswahl, kein Defekt.
   */
  async emitMainSyncBaseEvent(session: LiveSession, base: WorktreeBasis): Promise<void> {
    if (base.source === "origin" || base.reason === "off") return;
    // BUG-0260: „Projekt hat kein Haupt-Fern“ ist eine Konfigurationslage, kein
    // Defekt — wie `off` und `not-main-branch` als Skip benannt. Sonst steht in
    // der Sessions-Akte jedes Projekt ohne Fern als Fehler da.
    if (base.reason === "not-main-branch" || base.reason === "no-remote") {
      await this.emitSystem(session, "workspace.main_sync_skipped", {
        reason: base.reason,
        ...(base.detail ? { detail: base.detail } : {}),
      });
      return;
    }
    await this.emitSystem(session, "workspace.main_sync_failed", {
      reason: base.fetchReason,
      ...(base.detail ? { detail: base.detail } : {}),
    });
  }

  /** `summary`: a sentence for people where the kind alone says nothing (EPIC-P124 T124.4: cards of a proposal). */
  async emitSystem(session: LiveSession, kind: string, payload: Record<string, unknown>, summary?: string): Promise<void> {
    await this.emitEvents(session, [
      {
        type: "system",
        summary: summary ?? (kind === "session.interrupted" ? `${kind}: ${String(payload.reason)}` : kind),
        payload: { kind, ...payload },
      },
    ]);
    await this.deps.store.saveSnapshot(session.record.id, this.snapshotOf(session));
  }

  snapshotOf(session: LiveSession): SessionSnapshot {
    return {
      sessionId: session.record.id,
      status: session.record.status,
      lastSeq: session.record.lastSeq,
      adapterVersion: session.record.adapterVersion,
      savedAt: new Date().toISOString(),
      controlMode: session.record.controlMode,
      nativeSessionId: session.record.nativeSessionId,
      resumeVersion: session.record.resumeVersion,
      inputRevision: session.record.inputRevision,
      openActivities: [...session.activities.values()],
      ...(session.plan ? { plan: session.plan.plan, checkpoint: session.plan.checkpoint } : {}),
      originIntent: session.record.originIntent,
      focus: session.record.focus,
      handoverFrom: session.record.handoverFrom,
    };
  }

  /** Journal-Eintrag einer Session ohne laufenden Prozess — kein zweiter Schreiber, die Seq kommt vom Datensatz. */
  async appendCold(record: SessionRecord, kind: string, payload: Record<string, unknown>, summary?: string): Promise<void> {
    const event: NormalizedEvent = {
      seq: record.lastSeq + 1,
      ts: new Date().toISOString(),
      sessionId: record.id,
      type: "system",
      summary: summary ?? kind,
      payload: { kind, ...payload },
      blobRef: null,
    };
    await this.deps.store.append(record.id, [event]);
    record.lastSeq = event.seq;
    record.updatedAt = event.ts;
    this.persist(record);
  }

  async setStatus(session: LiveSession, status: SessionStatus): Promise<void> {
    const allowed = VALID_TRANSITIONS[session.record.status] ?? [];
    if (!allowed.includes(status) && session.record.status !== status) {
      throw new Error(
        `illegal session transition ${session.record.status} → ${status} (${session.record.id})`,
      );
    }
    // BUG-0272 (ADR-0116): der Zug hält den Modell-Endpoint. Sobald die Session
    // nicht mehr arbeitet, gibt sie ihn zurück — der Lease der Pforte hält ihren
    // KV-Cache trotzdem warm, damit der nächste Zug derselben Sitzung nicht von
    // vorn vorbehandeln muss.
    if (status !== "working" && status !== "starting") this.deps.gebeInferenzFrei(session);
    session.record.status = status;
    session.record.updatedAt = new Date().toISOString();
    this.persist(session.record);
    await this.deps.store.saveSnapshot(session.record.id, this.snapshotOf(session));
    if (status === "idle") this.deps.scheduleDrain(session.record.id);
  }

  persist(record: SessionRecord): void {
    this.deps.repo.persist(record);
  }
}
