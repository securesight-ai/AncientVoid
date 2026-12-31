import type { SessionsOptions } from "../features/sessions/application/sessions-options.ts";
import { SessionSteer } from "../features/sessions/application/session-steer.ts";
import { SessionQueueFlow } from "../features/sessions/application/session-queue-flow.ts";
import { SessionRecover } from "../features/sessions/application/session-recover.ts";
import { SessionHeartbeat } from "../features/sessions/application/session-heartbeat.ts";
import { TurnChoice } from "../features/sessions/application/turn-choice.ts";
import { SessionResume } from "../features/sessions/application/resume-session.ts";
import { onceSessionOf } from "../features/sessions/application/once-session.ts";
import type { Ack } from "@ancientvoid/contracts";
import type { LiveSession } from "../features/sessions/domain/session-state.ts";
import type { SessionKernel } from "./session-kernel.ts";
import type { wireSessionWorkspace } from "./session-workspace.ts";

export function wireSessionDelivery({ rt, k, calls, control, lead, projection, secondOpinion }: SessionKernel, opts: SessionsOptions, ports: ReturnType<typeof wireSessionWorkspace>) {
  const { open, workspace, halt, emitPrompt, withAttachments, createId } = ports;
  // EPIC-P117 T117.10 (ADR-0155 §3): der Wächter der Einmal-Session — an jedem Zustellort derselbe.
  const once = onceSessionOf((id) => k.store.replay(id));
  const resume: SessionResume = new SessionResume({
    open, registry: k.registry, interruption: control.interruption, releaseWriter: opts.releaseWriter,
    steerQueue: k.state.steerQueue, isShuttingDown: () => k.state.shuttingDown,
    get: calls.get, persist: calls.persist, once,
    setStatus: calls.setStatus,
    emitSystem: calls.emitSystem,
    emitEvents: calls.emitEvents,
    emitPrompt, workspaceBlocked: (s): string | null => workspace.workplaceUC.workspaceBlocked(s),
    claimDirectCheckout: (s) => workspace.workplaceUC.claimDirectCheckout(s),
    makeContext: calls.makeContext,
    submitAndWait: (s, m, f, a, k, sub): Promise<Ack> => steer.submitAndWait(s, m, f, a, k, sub),
    handoverDraft: (id) => rt.handoverDraft(id), rules: control.rules, plans: control.plans,
    lead: control.lead, // EPIC-P117 T117.14
  });

  const recoverUC = new SessionRecover({
    live: k.state.live, queue: k.queue, uncertainQueue: k.state.uncertainQueue, store: k.store,
    registry: k.registry, worktrees: k.worktrees, workspaceServices: k.workspaceServices,
    collaborators: k.collaborators, workspaces: k.workspaces, interruption: control.interruption,
    recovery: control.recovery, reviewTimer: control.reviewTimer, autoResumeInterrupted: k.autoResumeInterrupted,
    metrics: k.metrics, logger: k.logger, recoveryBudgetMs: k.recoveryBudgetMs, recoveryWaitMs: k.recoveryWaitMs,
    runner: k.runner, flow: control.flow, makeContext: calls.makeContext,
    setStatus: calls.setStatus,
    emitSystem: calls.emitSystem, list: calls.list,
    hasSeenInput: (id, iid) => steer.hasSeenInput(id, iid),
    dropOrphanedTools: (s) => projection.turnUC.dropOrphanedTools(s),
    healWaitingApproval: (s, r) => projection.emitUC.healWaitingApproval(s, r),
    endActivity: (id, aid, c) => rt.endActivity(id, aid, c),
    scheduleDrain: (id) => queueFlow.scheduleDrain(id), secondOpinionAusgleich: () => secondOpinion?.life?.recover() ?? Promise.resolve(), // EPIC-P117 T117.11
    persist: calls.persist, leadRecover: (records) => lead.leadRecoverUC.reconcile(records), // EPIC-P117 T117.14
  });

  const heartbeatUC = new SessionHeartbeat({
    live: k.state.live, activityTracker: control.activityTracker,
    autoResumeInterrupted: k.autoResumeInterrupted, recovery: control.recovery,
    interruption: control.interruption, logger: k.logger,
    isShuttingDown: () => k.state.shuttingDown,
    isHeartbeatRunning: () => k.state.heartbeatRunning,
    setHeartbeatRunning: (v) => { k.state.heartbeatRunning = v; },
    setStatus: calls.setStatus,
    emitSystem: calls.emitSystem,
  });

  // EPIC-P117 T117.4 (ADR-0155 §2): Prüfung, Auftrags-ID und Ablauf der Einmalwahl; `queueFlow`/`halt` ruft sie erst zur Laufzeit.
  const { inputs } = k;
  const turnChoice = new TurnChoice({
    inputs, store: k.store, registry: k.registry, queue: k.queue, sha256Hex: opts.sha256Hex,
    inferenzVoll: (s) => queueFlow.inferenzVoll(s), emitSystem: calls.emitSystem,
    stop: (id, a) => halt.stopNow(id, a),
  });

  const steer: SessionSteer = new SessionSteer({
    live: k.state.live, registry: k.registry, queue: k.queue, flow: control.flow,
    interruption: control.interruption, activityTracker: control.activityTracker,
    collaborators: k.collaborators, turnChoice, inputs, steerQueue: k.state.steerQueue,
    inFlightInputs: k.state.inFlightInputs, steerWaitMs: k.steerWaitMs,
    shuttingDown: () => k.state.shuttingDown, secretHold: calls.secretHold,
    get: calls.get, openStopped: (id): LiveSession | undefined => open.openStopped(id), once,
    workspaceBlocked: (s): string | null => workspace.workplaceUC.workspaceBlocked(s),
    resumeNow: (id, a): Promise<Ack> => resume.resumeNow(id, a),
    stopImpl: (id, a) => halt.stopNow(id, a), parkImpl: (id, a) => halt.park(id, a), // steerNow läuft in der Kette
    inferenzVoll: (s) => queueFlow.inferenzVoll(s),
    inferenzEndpoint: (s) => queueFlow.inferenzEndpoint(s),
    engineStarts: (s) => queueFlow.engineStarts(s),
    canDrain: (s) => queueFlow.canDrain(s),
    scheduleDrain: (id) => queueFlow.scheduleDrain(id),
    reserviereInferenz: (s) => queueFlow.reserviereInferenz(s),
    gebeInferenzFrei: (s) => queueFlow.gebeInferenzFrei(s),
    promptWithSkill: (s, t) => open.promptWithSkill(s, t),
    emitPrompt, emitSystem: calls.emitSystem,
    withAttachments, withAccessHint: calls.withAccessHint, rules: control.rules,
    claimDirectCheckout: (s) => workspace.workplaceUC.claimDirectCheckout(s),
    ensureWorkdir: async (s) => { await open.ensureWorkdir(s); },
    continueStopped: (s, i, a, m, launch) => open.continueStopped(s, i, a, m, launch),
    makeContext: calls.makeContext, setStatus: calls.setStatus,
    persist: calls.persist, lead: control.lead, // EPIC-P117 T117.14
    loggerError: (m, f) => k.logger.error(m, f), createId,
  });

  const queueFlow: SessionQueueFlow = new SessionQueueFlow({
    live: k.state.live, registry: k.registry, queue: k.queue,
    uncertainQueue: k.state.uncertainQueue, draining: k.state.draining, steerQueue: k.state.steerQueue,
    pforte: k.pforte, engineHold: k.engineHold, logger: k.logger, secretHold: calls.secretHold,
    hasSeenInput: (id, iid) => steer.hasSeenInput(id, iid),
    steerNow: (id, i, a, m) => steer.steerNow(id, i, a, m),
    emitSystem: calls.emitSystem,
    setStatus: calls.setStatus,
  });

  return { resume, recoverUC, heartbeatUC, steer, queueFlow };
}
