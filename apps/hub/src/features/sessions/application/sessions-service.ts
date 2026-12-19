/**
 * EPIC-P101 T101.22 / T112.52 — Sessions-Fassade ohne extends (N7=0).
 * `new SessionsService(opts)` und `createSessionsService(opts)` sind gleichwertig.
 */
import type {
  Ack,
  MainSyncApplyResult,
  MainSyncCheckResult,
  SessionRecord,
  WorkspaceStatus,
  PromptAttachment,
} from "@ancientvoid/contracts";
import { promptWithAttachments, actorKind } from "@ancientvoid/contracts";
import type { SessionsOptions } from "./sessions-options.ts";
import { type QueuedPrompt } from "../domain/session-queue.ts";
import {
  type LiveSession,
  sessionTitle,
  originFromPrompt,
} from "../domain/session-state.ts";
import type { SessionRecord as SessionRecordContract } from "@ancientvoid/contracts";
import { SessionApprovals } from "./session-approvals.ts";
import { SessionEvents } from "./session-events.ts";
import { SessionLifecycle } from "./session-lifecycle.ts";
import { SessionRecoveryOps } from "./recover-sessions.ts";
import { SessionSteering } from "./steer-session.ts";
import { SessionRuntime, type SessionRuntimeHost } from "./session-runtime.ts";
import { bootstrapSessionRuntime } from "./session-runtime-bootstrap.ts";
import { SessionSteer } from "./session-steer.ts";
import { SessionQueueFlow } from "./session-queue-flow.ts";
import { SessionHalt } from "./session-halt.ts";
import { SessionRecover } from "./session-recover.ts";
import { SessionHeartbeat } from "./session-heartbeat.ts";
import { SessionOpen } from "./session-open.ts";
import { TurnChoice } from "./turn-choice.ts";
import { SessionResume } from "./resume-session.ts";
import { SessionWorkspaceGroup } from "./session-workspace-group.ts";
import { onceSessionOf } from "./once-session.ts";

export type SessionsService = SessionRuntime & SessionsFacade;

interface SessionsFacade {
  resume(sessionId: string, actor?: string, releaseWriter?: boolean): Promise<Ack>;
  repair(sessionId: string, actor?: string): Promise<Ack>;
  park(sessionId: string, actor?: string): Promise<Ack>;
  delete(sessionId: string, actor?: string): Promise<Ack>;
  archive(sessionId: string, archived: boolean, actor?: string): Promise<SessionRecord>;
  setArchived(sessionId: string, archived: boolean): SessionRecord;
  setMeta(sessionId: string, meta: { title?: string | null; pinned?: boolean }): Promise<SessionRecord>;
  setAutoResumeOnLimit(sessionId: string, on: boolean, actor?: string): Promise<SessionRecord>;
  queued(sessionId: string): QueuedPrompt[];
  sendQueuedNow(sessionId: string, queueId: string, actor?: string): Promise<Ack>;
  unqueue(sessionId: string, queueId: string, actor?: string): Promise<boolean>;
  editQueued(
    sessionId: string, queueId: string,
    patch: { text?: string | undefined; move?: "front" | "back" | undefined },
    actor?: string, options?: { allowSecrets?: boolean },
  ): Promise<Ack>;
  mainSyncApply(sessionId: string, opts?: { skipFetch?: boolean; conflictStrategy?: "abort" | "favor-session" }): Promise<MainSyncApplyResult>;
  mainSyncCheck(sessionId: string): Promise<MainSyncCheckResult>;
  mainSyncCandidates(): ReturnType<SessionWorkspaceGroup["mainSyncUC"]["candidates"]>;
  workspaceService(sessionId: string, serviceId: string): ReturnType<SessionWorkspaceGroup["workplaceUC"]["workspaceService"]>;
  workspaceServiceLogs(sessionId: string, serviceId: string): ReturnType<SessionWorkspaceGroup["workplaceUC"]["workspaceServiceLogs"]>;
  workspaceStatus(sessionId: string): Promise<WorkspaceStatus | null>;
  workplacePreview(project: string): ReturnType<SessionWorkspaceGroup["workplaceUC"]["workplacePreview"]>;
  workplaceStatus(sessionId: string): ReturnType<SessionWorkspaceGroup["workplaceUC"]["workplaceStatus"]>;
  retryWorkspaceSetup(sessionId: string, actor?: string): Promise<Ack>;
  applyToProject(sessionId: string, actor?: string): ReturnType<SessionWorkspaceGroup["workplaceUC"]["applyToProject"]>;
  refreshMirror(sessionId: string): Promise<void>;
  suggestFocus(sessionId: string, actor?: string): Promise<SessionRecord>;
  recoverAll(): Promise<{ recovered: number; failed: number; reaped: string[]; uncontrolled: number }>;
  shutdown(options?: { keepWorkers?: boolean }): Promise<void>;
  runHeartbeat(): Promise<void>;
}

export function createSessionsService(opts: SessionsOptions): SessionsService {
  const rt = new SessionRuntime(opts);
  bootstrapSessionRuntime(rt, opts);

  // Kreuzverdrahtung über Bag (kein let/prefer-const-Kampf bei TDZ).
  const uc: {
    workspace: SessionWorkspaceGroup;
    open: SessionOpen;
    resume: SessionResume;
    halt: SessionHalt;
    steer: SessionSteer;
    queueFlow: SessionQueueFlow;
  } = {} as never;

  if (!opts.pathExists || !opts.purgeSessionFiles || !opts.readNativeIdFromWorkerLog || !opts.terminateSessionProcesses) {
    throw new Error(
      "SessionsOptions.pathExists/purgeSessionFiles/readNativeIdFromWorkerLog/terminateSessionProcesses fehlen — wireSessions / createSessionManager setzen session-fs",
    );
  }
  const terminateSessionProcesses = opts.terminateSessionProcesses;
  const pathExists = opts.pathExists;
  const createId = opts.createId ?? (() => crypto.randomUUID());
  const purgeSessionFiles = opts.purgeSessionFiles;
  const readNativeIdFromWorkerLog = opts.readNativeIdFromWorkerLog;

  uc.workspace = new SessionWorkspaceGroup({
    live: rt.live, store: rt.store, registry: rt.registry, repo: rt.repo,
    queue: rt.queue, uncertainQueue: rt.uncertainQueue, inFlightInputs: rt.inFlightInputs,
    collaborators: rt.collaborators, logger: rt.logger, metrics: rt.metrics,
    worktrees: rt.worktrees, workspaces: rt.workspaces, workspaceServices: rt.workspaceServices,
    manifestApprovals: rt.manifestApprovals, checkoutLeases: rt.checkoutLeases,
    operationStore: rt.operationStore, approvals: rt.approvals,
    workspaceApprovals: rt.workspaceApprovals, mainSyncSettings: rt.mainSyncSettings,
    defaultPermissionMode: rt.defaultPermissionMode, mirrorDataDir: rt.mirrorDataDir,
    recovery: rt.recovery, interruption: rt.interruption,
    get: (id) => rt.get(id), require: (id) => rt.require(id),
    persist: (r) => rt.persist(r),
    emitSystem: (s, k, p) => rt.emitSystem(s, k, p),
    emitEvents: (s, e) => rt.emitEvents(s, e),
    setStatus: (s, st) => rt.setStatus(s, st),
    workdirOf: (id) => rt.workdirOf(id),
    openStopped: (id): LiveSession | undefined => uc.open.openStopped(id),
    emitPrompt: (s, t, a, at) => emitPrompt(s, t, a, at),
    withAttachments: (s, i) => withAttachments(s, i),
    withAccessHint: (s, o, p) => rt.withAccessHint(s, o, p), rules: rt.rules,
    emitMainSyncBaseEvent: (s, b) => rt.emitMainSyncBaseEvent(s, b),
    makeContext: (s) => rt.makeContext(s),
    secretHold: (p) => rt.secretHold(p),
    chainWork: (id, w) => uc.queueFlow.chainWork(id, w),
    stop: (id, a) => uc.halt.stopNow(id, a), lead: rt.leadGuard, // läuft in der Kette (deleteNow/archiveNow) · EPIC-P117 T117.14
    pathExists, createId, purgeSessionFiles, terminateSessionProcesses,
    purgeSessionArtifacts: opts.artifacts?.purgeSession?.bind(opts.artifacts),
    revokeToken: opts.tokens?.revoke.bind(opts.tokens),
  });

  uc.open = new SessionOpen({
    live: rt.live, store: rt.store, registry: rt.registry, worktrees: rt.worktrees,
    collaborators: rt.collaborators, isShuttingDown: () => rt.shuttingDown,
    pathExists, readNativeIdFromWorkerLog,
    get: (id) => rt.get(id), setStatus: (s, st) => rt.setStatus(s, st),
    emitSystem: (s, k, p) => rt.emitSystem(s, k, p),
    emitMainSyncBaseEvent: (s, b) => rt.emitMainSyncBaseEvent(s, b),
    withAttachments: (s, i) => withAttachments(s, i),
    workspaceBlocked: (s): string | null => uc.workspace.workplaceUC.workspaceBlocked(s),
    claimDirectCheckout: (s) => uc.workspace.workplaceUC.claimDirectCheckout(s),
    runWorkspaceSetup: (s, m, h, b, a, k) => uc.workspace.workplaceUC.runWorkspaceSetup(s, m, h, b, a, k),
    mainSyncSettings: rt.mainSyncSettings, rules: rt.rules, makeContext: (s) => rt.makeContext(s), lead: rt.leadGuard, // EPIC-P117 T117.14
  });

  async function emitPrompt(s: LiveSession, text: string, actor?: string, attachments?: readonly PromptAttachment[]): Promise<void> {
    if (!s.record.handoverFrom) {
      if (!s.record.title) s.record.title = sessionTitle(text);
      s.record.originIntent ??= await rt.sessionOrigin(s.record) ?? originFromPrompt(text);
    }
    s.titlePrompt ??= text;
    const refs = attachments?.map((a) => ({ id: a.id, name: a.name, mimeType: a.mimeType, kind: a.kind, bytes: a.bytes, method: a.method }));
    await rt.emitEvents(s, [{
      type: "user",
      summary: text.slice(0, 200) || `${refs?.length ?? 0} Anhang/Anhänge`,
      payload: { kind: "session.prompt", text, actor: actor ?? null, ...(refs && refs.length > 0 ? { attachments: refs } : {}) },
    }]);
  }

  function withAttachments<T extends { text: string; attachments?: PromptAttachment[] | undefined }>(s: LiveSession, input: T): T {
    if (!input.attachments || input.attachments.length === 0) return input;
    const f = rt.registry.get(s.record.adapter)?.capabilities.features;
    if (f?.images || f?.files) return input;
    const { attachments, ...rest } = input;
    return { ...rest, text: promptWithAttachments(input.text, attachments) } as T;
  }

  // EPIC-P117 T117.10 (ADR-0155 §3): der Wächter der Einmal-Session — an jedem Zustellort derselbe.
  const once = onceSessionOf((id) => rt.store.replay(id));
  uc.resume = new SessionResume({
    open: uc.open, registry: rt.registry, interruption: rt.interruption, releaseWriter: opts.releaseWriter,
    steerQueue: rt.steerQueue, isShuttingDown: () => rt.shuttingDown,
    get: (id) => rt.get(id), persist: (r) => rt.persist(r), once,
    setStatus: (s, st) => rt.setStatus(s, st),
    emitSystem: (s, k, p) => rt.emitSystem(s, k, p),
    emitEvents: (s, e) => rt.emitEvents(s, e),
    emitPrompt, workspaceBlocked: (s): string | null => uc.workspace.workplaceUC.workspaceBlocked(s),
    claimDirectCheckout: (s) => uc.workspace.workplaceUC.claimDirectCheckout(s),
    makeContext: (s) => rt.makeContext(s),
    submitAndWait: (s, m, f, a, k, sub): Promise<Ack> => uc.steer.submitAndWait(s, m, f, a, k, sub),
    handoverDraft: (id) => rt.handoverDraft(id), rules: rt.rules,
    lead: rt.leadGuard, // EPIC-P117 T117.14
  });

  uc.halt = new SessionHalt({
    live: rt.live, queue: rt.queue, uncertainQueue: rt.uncertainQueue, store: rt.store,
    registry: rt.registry, worktrees: rt.worktrees, workspaceServices: rt.workspaceServices,
    checkoutLeases: rt.checkoutLeases, recovery: rt.recovery, metrics: rt.metrics,
    logger: rt.logger, setShuttingDown: (v) => { rt.shuttingDown = v; },
    heartbeatTimer: rt.heartbeatTimer, makeContext: (s) => rt.makeContext(s),
    setStatus: (s, st) => rt.setStatus(s, st),
    emitSystem: (s, k, p) => rt.emitSystem(s, k, p),
    dispatchDigest: (s) => rt.notificationsUC.dispatchDigest(s),
    teardownWorkspaceOnce: (id, a) => uc.workspace.workplaceUC.teardownWorkspaceOnce(id, a),
  });

  const recoverUC = new SessionRecover({
    live: rt.live, queue: rt.queue, uncertainQueue: rt.uncertainQueue, store: rt.store,
    registry: rt.registry, worktrees: rt.worktrees, workspaceServices: rt.workspaceServices,
    collaborators: rt.collaborators, workspaces: rt.workspaces, interruption: rt.interruption,
    recovery: rt.recovery, autoResumeInterrupted: rt.autoResumeInterrupted,
    metrics: rt.metrics, logger: rt.logger, recoveryBudgetMs: rt.recoveryBudgetMs,
    runner: rt.runner, flow: rt.flow, makeContext: (s) => rt.makeContext(s),
    setStatus: (s, st) => rt.setStatus(s, st),
    emitSystem: (s, k, p) => rt.emitSystem(s, k, p), list: () => rt.list(),
    hasSeenInput: (id, iid) => rt.hasSeenInput(id, iid),
    dropOrphanedTools: (s) => rt.dropOrphanedTools(s),
    healWaitingApproval: (s, r) => rt.healWaitingApproval(s, r),
    endActivity: (id, aid, c) => rt.endActivity(id, aid, c),
    scheduleDrain: (id) => uc.queueFlow.scheduleDrain(id), secondOpinionAusgleich: () => rt.secondOpinionLifeUC?.recover() ?? Promise.resolve(), // EPIC-P117 T117.11
    persist: (r) => rt.persist(r), leadRecover: (records) => rt.leadRecoverUC.reconcile(records), // EPIC-P117 T117.14
  });

  const heartbeatUC = new SessionHeartbeat({
    live: rt.live, activityTracker: rt.activityTracker,
    autoResumeInterrupted: rt.autoResumeInterrupted, recovery: rt.recovery,
    interruption: rt.interruption, logger: rt.logger,
    isShuttingDown: () => rt.shuttingDown,
    isHeartbeatRunning: () => rt.heartbeatRunning,
    setHeartbeatRunning: (v) => { rt.heartbeatRunning = v; },
    setStatus: (s, st) => rt.setStatus(s, st),
    emitSystem: (s, k, p) => rt.emitSystem(s, k, p),
  });

  // EPIC-P117 T117.4 (ADR-0155 §2): Prüfung, Auftrags-ID und Ablauf der Einmalwahl; `uc.queueFlow`/`uc.halt` ruft sie erst zur Laufzeit.
  if (!opts.sha256Hex || !opts.sessionInputs) throw new Error("SessionsOptions.sha256Hex/sessionInputs fehlen — wireSessions / createSessionManager setzen session-io-ports");
  const inputs = opts.sessionInputs(rt.db);
  const turnChoice = new TurnChoice({
    inputs, store: rt.store, registry: rt.registry, queue: rt.queue, sha256Hex: opts.sha256Hex,
    inferenzVoll: (s) => uc.queueFlow.inferenzVoll(s), emitSystem: (s, k, p) => rt.emitSystem(s, k, p),
    stop: (id, a) => uc.halt.stopNow(id, a),
  });

  uc.steer = new SessionSteer({
    live: rt.live, registry: rt.registry, queue: rt.queue, flow: rt.flow,
    interruption: rt.interruption, activityTracker: rt.activityTracker,
    collaborators: rt.collaborators, turnChoice, inputs, steerQueue: rt.steerQueue,
    inFlightInputs: rt.inFlightInputs, steerWaitMs: rt.steerWaitMs,
    shuttingDown: () => rt.shuttingDown, secretHold: (p) => rt.secretHold(p),
    get: (id) => rt.get(id), openStopped: (id): LiveSession | undefined => uc.open.openStopped(id), once,
    workspaceBlocked: (s): string | null => uc.workspace.workplaceUC.workspaceBlocked(s),
    resumeNow: (id, a): Promise<Ack> => uc.resume.resumeNow(id, a),
    stopImpl: (id, a) => uc.halt.stopNow(id, a), parkImpl: (id, a) => uc.halt.park(id, a), // steerNow läuft in der Kette
    inferenzVoll: (s) => uc.queueFlow.inferenzVoll(s),
    inferenzEndpoint: (s) => uc.queueFlow.inferenzEndpoint(s),
    canDrain: (s) => uc.queueFlow.canDrain(s),
    scheduleDrain: (id) => uc.queueFlow.scheduleDrain(id),
    reserviereInferenz: (s) => uc.queueFlow.reserviereInferenz(s),
    gebeInferenzFrei: (s) => uc.queueFlow.gebeInferenzFrei(s),
    promptWithSkill: (s, t) => uc.open.promptWithSkill(s, t),
    emitPrompt, emitSystem: (s, k, p) => rt.emitSystem(s, k, p),
    withAttachments, withAccessHint: (s, o, p) => rt.withAccessHint(s, o, p), rules: rt.rules,
    claimDirectCheckout: (s) => uc.workspace.workplaceUC.claimDirectCheckout(s),
    ensureWorkdir: async (s) => { await uc.open.ensureWorkdir(s); },
    continueStopped: (s, i, a, m, launch) => uc.open.continueStopped(s, i, a, m, launch),
    makeContext: (s) => rt.makeContext(s), setStatus: (s, st) => rt.setStatus(s, st),
    persist: (r) => rt.persist(r), lead: rt.leadGuard, // EPIC-P117 T117.14
    loggerError: (m, f) => rt.logger.error(m, f), createId,
  });

  uc.queueFlow = new SessionQueueFlow({
    live: rt.live, registry: rt.registry, queue: rt.queue,
    uncertainQueue: rt.uncertainQueue, draining: rt.draining, steerQueue: rt.steerQueue,
    pforte: rt.pforte, logger: rt.logger, secretHold: (p) => rt.secretHold(p),
    hasSeenInput: (id, iid) => rt.hasSeenInput(id, iid),
    steerNow: (id, i, a, m) => uc.steer.steerNow(id, i, a, m),
    emitSystem: (s, k, p) => rt.emitSystem(s, k, p),
    setStatus: (s, st) => rt.setStatus(s, st),
  });

  rt.steerUC = uc.steer;
  rt.queueFlowUC = uc.queueFlow;

  const lifecycleUC = new SessionLifecycle({
    create: (s, a, o) => uc.workspace.startUC.create(s, a, o),
    delete: (id, a) => uc.workspace.archiveUC.delete(id, a),
    archive: (id, ar, a) => uc.workspace.archiveUC.archive(id, ar, a),
    setArchived: (id, ar) => uc.workspace.archiveUC.setArchived(id, ar),
    setMeta: (id, m) => uc.workspace.archiveUC.setMeta(id, m),
    setAutoResumeOnLimit: (id, on, a) => uc.workspace.archiveUC.setAutoResumeOnLimit(id, on, a),
    resume: (id, a, release) => uc.resume.resume(id, a, release),
    repair: (id, a) => uc.resume.repair(id, a),
    park: (id, a) => uc.halt.park(id, a),
    stop: (id, a) => uc.halt.stop(id, a),
  });
  const steeringUC = new SessionSteering({
    steer: (id, i, a, m) => uc.steer.steer(id, i, a, m),
    queued: (id) => uc.queueFlow.queued(id),
    sendQueuedNow: (id, qid, a) => uc.queueFlow.sendQueuedNow(id, qid, a),
    unqueue: (id, qid, a) => uc.queueFlow.unqueue(id, qid, a),
    editQueued: (id, qid, p, a, o) => uc.queueFlow.editQueued(id, qid, p, a, o),
  });
  const approvalsUC = new SessionApprovals({ flow: rt.flow, budget: rt.budget, tools: () => rt.tools });
  rt.eventsUC = new SessionEvents({
    openStopped: (id) => uc.open.openStopped(id),
    liveGet: (id) => rt.live.get(id),
    sessionExists: (id) => rt.get(id) !== undefined,
    emitEvents: (s, e) => rt.emitEvents(s, e),
    storeNotification: (id, d, a) => rt.storeNotification(id, d, a),
    logger: rt.logger, metrics: rt.metrics,
    frameSubscribers: rt.frameSubscribers,
    notificationListeners: rt.notificationListeners,
  });
  const recoveryUC = new SessionRecoveryOps({
    recoverAll: () => recoverUC.recoverAll(),
    shutdown: (o) => uc.halt.shutdown(o),
    runHeartbeat: () => heartbeatUC.run(),
  });

  const host: SessionRuntimeHost = {
    automaticResume: (s) => uc.resume.automaticResume(s),
    dispatchDigest: (s) => rt.notificationsUC.dispatchDigest(s),
    inferenzEndpoint: (s) => uc.queueFlow.inferenzEndpoint(s),
    scheduleDrain: (id) => uc.queueFlow.scheduleDrain(id),
    parkFor: (s, r, a) => uc.halt.parkFor(s, r as SessionRecordContract["parkReason"], a),
    emitPrompt, withAttachments,
    continueStopped: (s, i, a) => uc.open.continueStopped(s, i, a),
    approvedTurnChoice: (s, i, a, approvalId) => uc.queueFlow.chainWork(s.record.id, () => uc.steer.steerNow(s.record.id, i, a, { approvalId })),
    create: (s, a, o) => lifecycleUC.start.execute(s, a, o),
    stop: (id, a) => lifecycleUC.stop.execute(id, a),
    steer: (id, i, a, m) => steeringUC.steer.execute(id, i, a, m),
    resolveWorkspaceSetup: (op, d) => uc.workspace.workplaceUC.resolveWorkspaceSetup(op, d),
    launchAdapter: (s, spec, options) => uc.workspace.startUC.launchAdapter(s, spec, options), // EPIC-P117 T117.14
    archive: (id, archived, actor) => lifecycleUC.archive.execute(id, archived, actor), claimDirectCheckout: (s) => uc.workspace.workplaceUC.claimDirectCheckout(s),
    gateWorkspace: (s, baseSha, spec, actor) => uc.workspace.workplaceUC.gateWorkspace(s, baseSha, spec, actor),
    openStopped: (id) => uc.open.openStopped(id),
    failWorkspace: (s, h, b, f) => uc.workspace.workplaceUC.failWorkspace(s, h, b, f),
    canDrain: (s) => uc.queueFlow.canDrain(s),
    gebeInferenzFrei: (s) => uc.queueFlow.gebeInferenzFrei(s),
  };
  rt.host = host;

  // UC-backed overrides (Approvals-Fassade + Heartbeat).
  rt.applyApprovedSteer = (id, d) => approvalsUC.applyApprovedSteer(id, d);
  rt.applyApproved = (id, d) => approvalsUC.applyApproved(id, d);
  rt.requestAgentAction = (k, id, p, a) => approvalsUC.requestAgentAction(k, id, p, a);
  rt.requestToolPermission = (id, req) => approvalsUC.requestToolPermission(id, req);
  rt.answerToolQuestion = (id, answers) => approvalsUC.answerToolQuestion(id, answers);
  rt.pollToolPermission = (id, pid) => approvalsUC.pollToolPermission(id, pid);
  rt.applyBudgetTopUp = (id, usd, a) => approvalsUC.applyBudgetTopUp(id, usd, a);
  rt.onNotification = (l) => rt.eventsUC.onNotification(l);
  rt.pushNotification = (id, d, a) => rt.eventsUC.pushNotification(id, d, a);
  rt.pushHubNotification = (d) => rt.eventsUC.pushHubNotification(d);
  rt.runHeartbeatImpl = () => heartbeatUC.run();

  const facade: SessionsFacade = {
    resume: (id, a, release) => lifecycleUC.resume.execute(id, a, release),
    repair: (id, a) => lifecycleUC.repair.execute(id, a),
    park: (id, a) => lifecycleUC.park.execute(id, a),
    delete: (id, a) => lifecycleUC.delete.execute(id, a),
    archive: (id, ar, a) => lifecycleUC.archive.execute(id, ar, a),
    setArchived: (id, ar) => lifecycleUC.archive.setArchived(id, ar),
    setMeta: (id, m) => lifecycleUC.meta.setMeta(id, m),
    setAutoResumeOnLimit: (id, on, a) => lifecycleUC.meta.setAutoResumeOnLimit(id, on, a),
    queued: (id) => steeringUC.queue.list(id),
    sendQueuedNow: (id, qid, a) => steeringUC.queue.sendNow(id, qid, a),
    unqueue: (id, qid, a) => steeringUC.queue.remove(id, qid, a),
    editQueued: (id, qid, p, a, o) => steeringUC.queue.edit(id, qid, p, a, o),
    mainSyncApply: (id, o) => uc.workspace.mainSyncUC.apply(id, o),
    mainSyncCheck: (id) => uc.workspace.mainSyncUC.check(id),
    mainSyncCandidates: () => uc.workspace.mainSyncUC.candidates(),
    workspaceService: (id, sid) => uc.workspace.workplaceUC.workspaceService(id, sid),
    workspaceServiceLogs: (id, sid) => uc.workspace.workplaceUC.workspaceServiceLogs(id, sid),
    workspaceStatus: (id) => uc.workspace.workplaceUC.workspaceStatus(id),
    workplacePreview: (p) => uc.workspace.workplaceUC.workplacePreview(p),
    workplaceStatus: (id) => uc.workspace.workplaceUC.workplaceStatus(id),
    retryWorkspaceSetup: (id, a) => uc.workspace.workplaceUC.retryWorkspaceSetup(id, a),
    applyToProject: (id, a) => uc.workspace.workplaceUC.applyToProject(id, a),
    refreshMirror: (id) => uc.workspace.mirrorUC.refresh(id),
    async suggestFocus(sessionId, actor) {
      if (actorKind(actor) !== "human" && actorKind(actor) !== "fleet") {
        throw new Error("Nur Menschen dürfen einen Fokus vorschlagen lassen.");
      }
      const original = rt.require(sessionId);
      const currentFocus = JSON.stringify(original.focus ?? null);
      const title = await rt.requestFocusTitle(sessionId);
      if (!title) throw new Error("Kein Fokusvorschlag verfügbar");
      return uc.queueFlow.chainWork(sessionId, async () => {
        const live = rt.live.get(sessionId) ?? uc.open.openStopped(sessionId);
        const record = live?.record ?? rt.require(sessionId);
        if (JSON.stringify(record.focus ?? null) !== currentFocus) {
          throw new Error("Der Fokus wurde während der Anfrage geändert.");
        }
        record.focus = { text: title, source: "model", setAt: new Date().toISOString() };
        if (live) await rt.emitSystem(live, "session.focus", { focus: record.focus });
        rt.persist(record);
        return record;
      });
    },
    recoverAll: () => recoveryUC.recover.execute(),
    shutdown: (o) => recoveryUC.shutdown.execute(o),
    runHeartbeat: () => recoveryUC.heartbeat.execute(),
  };

  return Object.assign(rt, facade);
}

/** Aufrufbar als `new SessionsService(opts)` — gibt dasselbe Objekt wie die Factory. */
export const SessionsService = createSessionsService as unknown as {
  new (opts: SessionsOptions): SessionsService;
};
