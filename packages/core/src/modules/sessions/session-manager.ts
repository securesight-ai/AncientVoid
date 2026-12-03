/**
 * EPIC-P101 T101.20 — dünne Fassade: öffentliche API delegiert an Use Cases.
 */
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
import type { NotificationDraft } from "../notifications/index.ts";
import type { AgentActionKind } from "./approval-flow.ts";
import {
  SessionApprovals,
  SessionEvents,
  SessionLifecycle,
  SessionRecoveryOps,
  SessionSteering,
  SessionWorkplace,
} from "./application/index.ts";
import { SessionManagerLifecycle } from "./session-manager-lifecycle.ts";
import type { SessionManagerOptions } from "./session-manager-options.ts";
import type { QueuedPrompt } from "./session-queue.ts";
import type { SessionCreateOptions, SteerMeta } from "./session-state.ts";

export type { AdapterUsageSnapshot } from "./application/session-queries.ts";
export type { SessionManagerObservability, SessionManagerOptions } from "./session-manager-options.ts";

export class SessionManager extends SessionManagerLifecycle {
  private readonly lifecycleUC: SessionLifecycle;
  private readonly steeringUC: SessionSteering;
  private readonly approvalsUC: SessionApprovals;
  private readonly workplaceUC: SessionWorkplace;
  private readonly eventsUC: SessionEvents;
  private readonly recoveryUC: SessionRecoveryOps;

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
