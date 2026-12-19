import type { SessionsOptions } from "../features/sessions/application/sessions-options.ts";
import { SessionSteer } from "../features/sessions/application/session-steer.ts";
import { SessionQueueFlow } from "../features/sessions/application/session-queue-flow.ts";
import { SessionRecover } from "../features/sessions/application/session-recover.ts";
import { SessionHeartbeat } from "../features/sessions/application/session-heartbeat.ts";
import { TurnChoice } from "../features/sessions/application/turn-choice.ts";
import { SessionResume } from "../features/sessions/application/resume-session.ts";
import { onceSessionOf } from "../features/sessions/application/once-session.ts";
import type { SessionRuntime } from "../features/sessions/application/session-runtime.ts";
import type { Ack } from "@ancientvoid/contracts";
import type { LiveSession } from "../features/sessions/domain/session-state.ts";
import type { wireSessionWorkspace } from "./session-workspace.ts";

export function wireSessionDelivery(rt: SessionRuntime, opts: SessionsOptions, ports: ReturnType<typeof wireSessionWorkspace>) {
  const { open, workspace, halt, emitPrompt, withAttachments, createId } = ports;
  // EPIC-P117 T117.10 (ADR-0155 §3): der Wächter der Einmal-Session — an jedem Zustellort derselbe.
  const once = onceSessionOf((id) => rt.store.replay(id));
  const resume: SessionResume = new SessionResume({
    open, registry: rt.registry, interruption: rt.interruption, releaseWriter: opts.releaseWriter,
    steerQueue: rt.steerQueue, isShuttingDown: () => rt.shuttingDown,
    get: (id) => rt.get(id), persist: (r) => rt.persist(r), once,
    setStatus: (s, st) => rt.setStatus(s, st),
    emitSystem: (s, k, p) => rt.emitSystem(s, k, p),
    emitEvents: (s, e) => rt.emitEvents(s, e),
    emitPrompt, workspaceBlocked: (s): string | null => workspace.workplaceUC.workspaceBlocked(s),
    claimDirectCheckout: (s) => workspace.workplaceUC.claimDirectCheckout(s),
    makeContext: (s) => rt.makeContext(s),
    submitAndWait: (s, m, f, a, k, sub): Promise<Ack> => steer.submitAndWait(s, m, f, a, k, sub),
    handoverDraft: (id) => rt.handoverDraft(id), rules: rt.rules,
    lead: rt.leadGuard, // EPIC-P117 T117.14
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
    scheduleDrain: (id) => queueFlow.scheduleDrain(id), secondOpinionAusgleich: () => rt.secondOpinionLifeUC?.recover() ?? Promise.resolve(), // EPIC-P117 T117.11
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

  // EPIC-P117 T117.4 (ADR-0155 §2): Prüfung, Auftrags-ID und Ablauf der Einmalwahl; `queueFlow`/`halt` ruft sie erst zur Laufzeit.
  if (!opts.sha256Hex || !opts.sessionInputs) throw new Error("SessionsOptions.sha256Hex/sessionInputs fehlen — wireSessions / createSessionManager setzen session-io-ports");
  const inputs = opts.sessionInputs(rt.db);
  const turnChoice = new TurnChoice({
    inputs, store: rt.store, registry: rt.registry, queue: rt.queue, sha256Hex: opts.sha256Hex,
    inferenzVoll: (s) => queueFlow.inferenzVoll(s), emitSystem: (s, k, p) => rt.emitSystem(s, k, p),
    stop: (id, a) => halt.stopNow(id, a),
  });

  const steer: SessionSteer = new SessionSteer({
    live: rt.live, registry: rt.registry, queue: rt.queue, flow: rt.flow,
    interruption: rt.interruption, activityTracker: rt.activityTracker,
    collaborators: rt.collaborators, turnChoice, inputs, steerQueue: rt.steerQueue,
    inFlightInputs: rt.inFlightInputs, steerWaitMs: rt.steerWaitMs,
    shuttingDown: () => rt.shuttingDown, secretHold: (p) => rt.secretHold(p),
    get: (id) => rt.get(id), openStopped: (id): LiveSession | undefined => open.openStopped(id), once,
    workspaceBlocked: (s): string | null => workspace.workplaceUC.workspaceBlocked(s),
    resumeNow: (id, a): Promise<Ack> => resume.resumeNow(id, a),
    stopImpl: (id, a) => halt.stopNow(id, a), parkImpl: (id, a) => halt.park(id, a), // steerNow läuft in der Kette
    inferenzVoll: (s) => queueFlow.inferenzVoll(s),
    inferenzEndpoint: (s) => queueFlow.inferenzEndpoint(s),
    canDrain: (s) => queueFlow.canDrain(s),
    scheduleDrain: (id) => queueFlow.scheduleDrain(id),
    reserviereInferenz: (s) => queueFlow.reserviereInferenz(s),
    gebeInferenzFrei: (s) => queueFlow.gebeInferenzFrei(s),
    promptWithSkill: (s, t) => open.promptWithSkill(s, t),
    emitPrompt, emitSystem: (s, k, p) => rt.emitSystem(s, k, p),
    withAttachments, withAccessHint: (s, o, p) => rt.withAccessHint(s, o, p), rules: rt.rules,
    claimDirectCheckout: (s) => workspace.workplaceUC.claimDirectCheckout(s),
    ensureWorkdir: async (s) => { await open.ensureWorkdir(s); },
    continueStopped: (s, i, a, m, launch) => open.continueStopped(s, i, a, m, launch),
    makeContext: (s) => rt.makeContext(s), setStatus: (s, st) => rt.setStatus(s, st),
    persist: (r) => rt.persist(r), lead: rt.leadGuard, // EPIC-P117 T117.14
    loggerError: (m, f) => rt.logger.error(m, f), createId,
  });

  const queueFlow: SessionQueueFlow = new SessionQueueFlow({
    live: rt.live, registry: rt.registry, queue: rt.queue,
    uncertainQueue: rt.uncertainQueue, draining: rt.draining, steerQueue: rt.steerQueue,
    pforte: rt.pforte, logger: rt.logger, secretHold: (p) => rt.secretHold(p),
    hasSeenInput: (id, iid) => rt.hasSeenInput(id, iid),
    steerNow: (id, i, a, m) => steer.steerNow(id, i, a, m),
    emitSystem: (s, k, p) => rt.emitSystem(s, k, p),
    setStatus: (s, st) => rt.setStatus(s, st),
  });

  return { resume, recoverUC, heartbeatUC, steer, queueFlow };
}
