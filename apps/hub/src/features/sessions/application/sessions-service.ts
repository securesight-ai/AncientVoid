import type {
  Ack,
  EmittedEvent,
  HubNotification,
  MainSyncApplyResult,
  NormalizedEvent,
  NotificationAction,
  SessionRecord,
  SteerInput,
  ToolPermissionPoll,
  ToolPermissionRequest,
  WsStreamFrames,
} from "@ancientvoid/contracts";
import { isCompactionCommand } from "@ancientvoid/contracts";
import type { NotificationDraft } from "../../../../../../packages/core/src/modules/sessions/application/ports.ts";
import type { AgentActionKind } from "../../../../../../packages/core/src/modules/sessions/approval-flow.ts";
import type { SessionManagerOptions } from "../../../../../../packages/core/src/modules/sessions/session-manager-options.ts";
import { type QueuedPrompt } from "../../../../../../packages/core/src/modules/sessions/session-queue.ts";
import { type SteerMeta, type LiveSession, type SessionCreateOptions } from "../domain/session-state.ts";
import {
  SessionApprovals,
  SessionEvents,
  SessionLifecycle,
  SessionRecoveryOps,
  SessionSteering,
  SessionWorkplace,
} from "../../../../../../packages/core/src/modules/sessions/application/index.ts";
import { SessionLifecycleHalt } from "./session-lifecycle-halt.ts";
import { STEER_TIMEOUT_DETAIL } from "./session-lifecycle-shared.ts";

export type { AdapterUsageSnapshot } from "./session-queries.ts";

/**
 * EPIC-P101 T101.22 — SessionsService (öffentliche API).
 * T106.61: Lifecycle-Implementierung in application-Slices.
 */
export class SessionsService extends SessionLifecycleHalt {
  protected override queuedImpl(sessionId: string): QueuedPrompt[] {
    return this.queue.list(sessionId).map(item => this.uncertainQueue.has(item.id) ? { ...item, delivery: "unknown" as const } : item);
  }

  /** BUG-0114: einen vorgemerkten Prompt sofort steuern — mitten in den
   * laufenden Zug statt am Zugende. Ablehnung stellt die Vormerkung wieder
   * her (hinten, ehrlich sichtbar) — der Text geht nie verloren. */
  protected override async sendQueuedNowImpl(sessionId: string, queueId: string, actor?: string): Promise<Ack> {
    return this.chainWork(sessionId, async () => {
      const item = this.queue.list(sessionId).find(q => q.id === queueId);
      if (!item) return { ok: false, detail: "nicht mehr in der Warteschlange" };
      const session = this.live.get(sessionId);
      if (!session) return { ok: false, detail: "Session nicht aktiv" };
      if (this.uncertainQueue.has(queueId)) return { ok: false, detail: "Annahme unklar — zuerst den Verlauf prüfen." };
      // ADR-0085: "now" ist erlaubt, wenn der Adapter lenken kann — auch wenn er Meldungen
      // erst im naechsten Zug annimmt (Pi). Abgelehnt wird nur, was weder lenken kann noch
      // im laufenden Zug annehmen wuerde.
      const caps = this.registry.get(session.record.adapter)?.capabilities;
      if (caps?.promptDelivery === "next-turn" && caps?.midTurnInput !== true && session.record.status !== "idle")
        return { ok: false, detail: "Dieser Adapter kann während des laufenden Zugs keine weitere Nachricht annehmen (Pi lenkt erst im nächsten Zug — ein zweiter Lauf auf derselben Sitzung überschreibt die Dateien). Die Nachricht bleibt vorgemerkt und geht automatisch raus, wenn der Zug fertig ist." };
      return this.deliverQueued(session, item, actor);
    });
  }

  protected override async deliverQueued(session: LiveSession, item: QueuedPrompt, actor?: string): Promise<Ack> {
    this.uncertainQueue.add(item.id);
    await this.emitSystem(session, "session.queue_submitting", { queueId: item.id });
    let ack: Ack;
    try {
      ack = await this.steerNow(session.record.id, { kind: "prompt", text: item.text, ...(item.attachments ? { attachments: item.attachments } : {}) }, actor ?? item.actor ?? undefined, { fromQueue: true, inputId: item.id });
    } catch (err) {
      ack = { ok: false, detail: STEER_TIMEOUT_DETAIL };
      await this.emitSystem(session, "session.queue_uncertain", { queueId: item.id, detail: String(err).slice(0, 500) });
    }
    if (ack.detail === STEER_TIMEOUT_DETAIL) {
      if (["working", "idle"].includes(session.record.status)) await this.setStatus(session, "error");
      await this.emitSystem(session, "session.recovery_blocked", { queueId: item.id, detail: "Nachrichtenannahme unklar — Verlauf prüfen, abbrechen oder übergeben. Kein automatisches erneutes Senden." });
    }
    if (ack.ok) {
      this.queue.remove(session.record.id, item.id);
      if (isCompactionCommand(item.text) && this.canDrain(session)) this.scheduleDrain(session.record.id);
    }
    if (ack.detail !== STEER_TIMEOUT_DETAIL) {
      await this.emitSystem(session, "session.queue_ack", { queueId: item.id, ok: ack.ok });
      this.uncertainQueue.delete(item.id);
    }
    await this.emitSystem(session, "session.dequeued", { queueId: item.id, ok: ack.ok, ...(ack.ok ? {} : { detail: ack.detail ?? null }) });
    return ack;
  }

  /** EPIC-P15 T15.3: drop one waiting prompt before it is sent. */
  protected override async unqueueImpl(sessionId: string, queueId: string, actor?: string): Promise<boolean> {
    const removed = this.queue.remove(sessionId, queueId);
    if (removed) this.uncertainQueue.delete(queueId);
    const session = this.live.get(sessionId);
    if (removed && session) await this.emitSystem(session, "session.unqueued", { queueId, actor: actor ?? null });
    return removed;
  }

  /**
   * ADR-0085: eine vorgemerkte Meldung nachtraeglich aendern — ihr Text und/oder ihre
   * Stelle in der Reihe. Solange sie noch nicht unterwegs ist, ist die Warteschlange die
   * einzige Quelle; eine Annahme mit unklarem Ausgang (uncertainQueue) ist tabu, weil der
   * Prompt dann laeuft und sein Wort bereits beim Adapter liegt.
   */
  protected override async editQueuedImpl(sessionId: string, queueId: string, patch: { text?: string | undefined; move?: "front" | "back" | undefined }, actor?: string, options: { allowSecrets?: boolean } = {}): Promise<Ack> {
    const held = options.allowSecrets ? null : this.secretHold(patch.text);
    if (held) throw held;
    return this.chainWork(sessionId, async () => {
      const entry = this.queue.list(sessionId).find(q => q.id === queueId);
      if (!entry) return { ok: false, detail: "nicht mehr in der Warteschlange" };
      if (this.uncertainQueue.has(queueId)) return { ok: false, detail: "Annahme dieses Prompts ist unklar — Verlauf prüfen, nicht nachträglich ändern." };
      const text = patch.text === undefined ? undefined : patch.text.trim();
      if (text !== undefined && text === "") return { ok: false, detail: "leerer Text wird nicht vorgemerkt" };
      if (text === undefined && !patch.move) return { ok: false, detail: "nichts zu ändern" };
      if (text !== undefined && text !== entry.text) {
        if (!this.queue.updateText(sessionId, queueId, text)) return { ok: false, detail: "nicht mehr in der Warteschlange" };
      }
      if (patch.move) this.queue.moveTo(sessionId, queueId, patch.move);
      const position = this.queue.list(sessionId).findIndex(q => q.id === queueId);
      const session = this.live.get(sessionId);
      if (session) {
        if (text !== undefined && text !== entry.text) await this.emitSystem(session, "session.queue_edited", { queueId, actor: actor ?? null });
        if (patch.move) await this.emitSystem(session, "session.queue_moved", { queueId, position: position + 1, actor: actor ?? null });
      }
      return { ok: true, ...(position >= 0 ? { detail: `position ${position + 1}` } : {}) };
    });
  }

  protected readonly lifecycleUC: SessionLifecycle;
  protected readonly steeringUC: SessionSteering;
  protected readonly approvalsUC: SessionApprovals;
  protected readonly workplaceUC: SessionWorkplace;
  protected readonly eventsUC: SessionEvents;
  protected readonly recoveryUC: SessionRecoveryOps;

  constructor(opts: SessionManagerOptions) {
    super(opts);
    this.lifecycleUC = new SessionLifecycle({
      create: (spec, actor, options) => this.createImpl(spec, actor, options),
      delete: (sessionId, actor) => this.deleteImpl(sessionId, actor),
      archive: (sessionId, archived, actor) => this.archiveImpl(sessionId, archived, actor),
      setArchived: (sessionId, archived) => this.setArchivedImpl(sessionId, archived),
      setMeta: (sessionId, meta) => this.setMetaImpl(sessionId, meta),
      setAutoResumeOnLimit: (sessionId, on, actor) => this.setAutoResumeOnLimitImpl(sessionId, on, actor),
      resume: (sessionId, actor) => this.resumeImpl(sessionId, actor),
      repair: (sessionId, actor) => this.repairImpl(sessionId, actor),
      park: (sessionId, actor) => this.parkImpl(sessionId, actor),
      stop: (sessionId, actor) => this.stopImpl(sessionId, actor),
    });
    this.steeringUC = new SessionSteering({
      steer: (sessionId, input, actor, meta) => this.steerImpl(sessionId, input, actor, meta),
      queued: (sessionId) => this.queuedImpl(sessionId),
      sendQueuedNow: (sessionId, queueId, actor) => this.sendQueuedNowImpl(sessionId, queueId, actor),
      unqueue: (sessionId, queueId, actor) => this.unqueueImpl(sessionId, queueId, actor),
      editQueued: (sessionId, queueId, patch, actor, options) =>
        this.editQueuedImpl(sessionId, queueId, patch, actor, options),
    });
    this.approvalsUC = new SessionApprovals({
      flow: this.flow,
      budget: this.budget,
      tools: () => this.tools,
    });
    this.workplaceUC = new SessionWorkplace({
      mainSyncApply: (sessionId, syncOpts) => this.mainSyncApplyImpl(sessionId, syncOpts),
      workspaceService: (sessionId, serviceId) => this.workspaceServiceImpl(sessionId, serviceId),
      refreshMirror: (sessionId) => this.refreshMirrorImpl(sessionId),
    });
    this.eventsUC = new SessionEvents({
      openStopped: (sessionId) => this.openStopped(sessionId),
      liveGet: (sessionId) => this.live.get(sessionId),
      sessionExists: (sessionId) => this.get(sessionId) !== undefined,
      emitEvents: (session, events) => this.emitEvents(session, events),
      storeNotification: (sessionId, draft, action) => this.storeNotification(sessionId, draft, action),
      logger: this.logger,
      metrics: this.metrics,
      frameSubscribers: this.frameSubscribers,
      notificationListeners: this.notificationListeners,
    });
    this.recoveryUC = new SessionRecoveryOps({
      recoverAll: () => this.recoverAllImpl(),
      shutdown: (options) => this.shutdownImpl(options),
      runHeartbeat: () => this.runHeartbeatImpl(),
    });
  }

  create(spec: unknown, actor?: string, options?: SessionCreateOptions): Promise<SessionRecord> {
    return this.lifecycleUC.start.execute(spec, actor, options);
  }
  delete(sessionId: string, actor?: string): Promise<Ack> {
    return this.lifecycleUC.delete.execute(sessionId, actor);
  }
  archive(sessionId: string, archived: boolean, actor?: string): Promise<SessionRecord> {
    return this.lifecycleUC.archive.execute(sessionId, archived, actor);
  }
  setArchived(sessionId: string, archived: boolean): SessionRecord {
    return this.lifecycleUC.archive.setArchived(sessionId, archived);
  }
  setMeta(sessionId: string, meta: { title?: string | null; pinned?: boolean }): Promise<SessionRecord> {
    return this.lifecycleUC.meta.setMeta(sessionId, meta);
  }
  setAutoResumeOnLimit(sessionId: string, on: boolean, actor?: string): Promise<SessionRecord> {
    return this.lifecycleUC.meta.setAutoResumeOnLimit(sessionId, on, actor);
  }
  resume(sessionId: string, actor?: string): Promise<Ack> {
    return this.lifecycleUC.resume.execute(sessionId, actor);
  }
  repair(sessionId: string, actor?: string): Promise<Ack> {
    return this.lifecycleUC.repair.execute(sessionId, actor);
  }
  park(sessionId: string, actor?: string): Promise<Ack> {
    return this.lifecycleUC.park.execute(sessionId, actor);
  }
  stop(sessionId: string, actor?: string): Promise<Ack> {
    return this.lifecycleUC.stop.execute(sessionId, actor);
  }

  steer(sessionId: string, input: SteerInput, actor?: string, meta?: SteerMeta): Promise<Ack> {
    return this.steeringUC.steer.execute(sessionId, input, actor, meta);
  }
  queued(sessionId: string): QueuedPrompt[] {
    return this.steeringUC.queue.list(sessionId);
  }
  sendQueuedNow(sessionId: string, queueId: string, actor?: string): Promise<Ack> {
    return this.steeringUC.queue.sendNow(sessionId, queueId, actor);
  }
  unqueue(sessionId: string, queueId: string, actor?: string): Promise<boolean> {
    return this.steeringUC.queue.remove(sessionId, queueId, actor);
  }
  editQueued(
    sessionId: string,
    queueId: string,
    patch: { text?: string | undefined; move?: "front" | "back" | undefined },
    actor?: string,
    options: { allowSecrets?: boolean } = {},
  ): Promise<Ack> {
    return this.steeringUC.queue.edit(sessionId, queueId, patch, actor, options);
  }

  override applyApprovedSteer(approvalId: string, decidedByLabel?: string): Promise<Ack> {
    return this.approvalsUC.applyApprovedSteer(approvalId, decidedByLabel);
  }
  override applyApproved(approvalId: string, decidedByLabel?: string): Promise<Ack> {
    return this.approvalsUC.applyApproved(approvalId, decidedByLabel);
  }
  override requestAgentAction(
    kind: AgentActionKind,
    sessionId: string | null,
    payload: Record<string, unknown>,
    actor: string,
  ): Promise<Ack & { approvalId?: string }> {
    return this.approvalsUC.requestAgentAction(kind, sessionId, payload, actor);
  }
  override requestToolPermission(
    sessionId: string,
    req: ToolPermissionRequest,
  ): Promise<{ ok: true; id: string } | { ok: false; detail: string }> {
    return this.approvalsUC.requestToolPermission(sessionId, req);
  }
  override answerToolQuestion(id: string, answers: Record<string, string>): boolean {
    return this.approvalsUC.answerToolQuestion(id, answers);
  }
  override pollToolPermission(sessionId: string, id: string): Promise<ToolPermissionPoll | undefined> {
    return this.approvalsUC.pollToolPermission(sessionId, id);
  }
  override applyBudgetTopUp(sessionId: string, newBudgetUsd: number, actor?: string): Promise<Ack> {
    return this.approvalsUC.applyBudgetTopUp(sessionId, newBudgetUsd, actor);
  }

  mainSyncApply(
    sessionId: string,
    opts: { skipFetch?: boolean; conflictStrategy?: "abort" | "favor-session" } = {},
  ): Promise<MainSyncApplyResult> {
    return this.workplaceUC.mainSyncApply(sessionId, opts);
  }
  workspaceService(
    sessionId: string,
    serviceId: string,
  ): { serviceId: string; state: string; port: number | null; pid: number | null } | null {
    return this.workplaceUC.workspaceService(sessionId, serviceId);
  }
  refreshMirror(sessionId: string): Promise<void> {
    return this.workplaceUC.refreshMirror(sessionId);
  }

  override subscribe(sessionId: string, cb: (events: NormalizedEvent[]) => void): () => void {
    return this.eventsUC.subscribe(sessionId, cb);
  }
  override subscribeFrames(sessionId: string, cb: (frames: WsStreamFrames) => void): () => void {
    return this.eventsUC.subscribeFrames(sessionId, cb);
  }
  override recordHubEvents(sessionId: string, events: EmittedEvent[]): Promise<boolean> {
    return this.eventsUC.recordHubEvents(sessionId, events);
  }
  override onNotification(listener: (n: HubNotification) => unknown): void {
    this.eventsUC.onNotification(listener);
  }
  override pushNotification(
    sessionId: string,
    draft: NotificationDraft,
    action?: NotificationAction | null,
  ): HubNotification | null {
    return this.eventsUC.pushNotification(sessionId, draft, action);
  }
  override pushHubNotification(draft: NotificationDraft): HubNotification {
    return this.eventsUC.pushHubNotification(draft);
  }

  recoverAll(): Promise<{ recovered: number; failed: number; reaped: string[]; uncontrolled: number }> {
    return this.recoveryUC.recover.execute();
  }
  shutdown(options: { keepWorkers?: boolean } = {}): Promise<void> {
    return this.recoveryUC.shutdown.execute(options);
  }
  runHeartbeat(): Promise<void> {
    return this.recoveryUC.heartbeat.execute();
  }

}
