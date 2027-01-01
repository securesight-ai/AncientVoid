/** EPIC-P112 T112.128 — Regeln, Wiederaufnahme, Budget, Freigaben und Werkzeugfragen des Sessions-Kerns. */
import { planCall, REVIEW_TIMER_ACTOR, REVIEW_TIMER_MS } from "@ancientvoid/contracts";
import { ApprovalFlow } from "../features/sessions/application/approval-flow.ts";
import type { LeadGuard } from "../features/sessions/application/lead-guard.ts";
import { onceSessionOf } from "../features/sessions/application/once-session.ts";
import { SessionActivities } from "../features/sessions/application/session-activity.ts";
import { SessionInterruption } from "../features/sessions/application/session-interruption.ts";
import { PlanGuard } from "../features/sessions/application/plan-guard.ts";
import { ReviewTimer } from "../features/sessions/application/review-timer.ts";
import { SessionPlans } from "../features/sessions/application/session-plans.ts";
import { SessionRecovery } from "../features/sessions/application/session-recovery.ts";
import { SessionRules } from "../features/sessions/application/session-rules.ts";

import type { SessionRuntime, SessionRuntimeHost } from "../features/sessions/application/session-runtime.ts";
import type { SessionsOptions } from "../features/sessions/application/sessions-options.ts";
import { ToolPermissions } from "../features/sessions/application/tool-permissions.ts";
import { BudgetGuard } from "../features/sessions/domain/budget-guard.ts";
import type { SessionKernelCalls } from "./session-kernel-calls.ts";
import type { SessionKernelPorts } from "./session-kernel-ports.ts";

export type SessionKernelControl = ReturnType<typeof wireSessionControl>;

export function wireSessionControl(k: SessionKernelPorts, calls: SessionKernelCalls, host: SessionRuntimeHost, rt: () => SessionRuntime, opts: SessionsOptions) {
  const { store, registry, logger } = k;
  const { live } = k.state;
  const { emitSystem, setStatus, makeContext } = calls;
  const replay = (id: string) => store.replay(id);
  /** EPIC-P117 T117.14: der Führungswächter des Kerns als Hafen — an jeder Stelle derselbe. */
  const lead: LeadGuard = {
    guard: (session, options) => rt().leadGuard.guard(session, options),
    refusal: (session, options) => rt().leadGuard.refusal(session, options),
  };

  const activityTracker = new SessionActivities({
    session: (id) => live.get(id),
    emit: emitSystem,
    working: (session) => setStatus(session, "working"),
    settle: (session, code) => setStatus(session, "idle").then(() => emitSystem(session, "session.turn_end", { code })),
    settleFailed: (session) => setStatus(session, "error"),
  });
  const rules = new SessionRules({ options: opts.sessionRules, ...(opts.chatFace ? { chatFace: opts.chatFace } : {}), ...(opts.chatPlace ? { chatPlace: opts.chatPlace } : {}), planReport: (id) => registry.get(id)?.capabilities.features.planReport === true, learningLoop: opts.learningLoop, replay, emit: emitSystem, warn: (msg, fields) => logger.warn(msg, fields) });
  const plans = new SessionPlans({ store, session: (id) => live.get(id), emit: calls.emitEvents });
  const planGuard = new PlanGuard({
    midTurn: (session) => session.adapter.capabilities().midTurnInput === true,
    call: (session) => (opts.sessionRules?.command && registry.get(session.record.adapter)?.capabilities.features.planReport === true ? planCall({ command: opts.sessionRules.command, sessionId: session.record.id }) : null),
    planGuide: opts.sessionRules?.planGuide,
    queued: (id) => k.queue.count(id),
    send: (session, text) => session.adapter.steer(session.handle!, { kind: "prompt", text }, makeContext(session)),
    emit: emitSystem,
    warn: (msg, fields) => logger.warn(msg, fields),
  });
  // ADR-0194: Review-Angebot ohne Reaktion → nach fünf Minuten der feste Auftrag, höchstens einmal je Nachricht des Menschen.
  const reviewTimer = new ReviewTimer({
    delayMs: REVIEW_TIMER_MS,
    now: () => Date.now(),
    send: (session, text) => rt().steer(session.record.id, { kind: "prompt", text }, REVIEW_TIMER_ACTOR),
    emit: emitSystem,
    warn: (msg, fields) => logger.warn(msg, fields),
  });
  const recovery = new SessionRecovery({
    error: (err) => logger.error("automatic recovery failed", { err: String(err) }),
    events: replay,
    declaration: (id) => registry.get(id)?.capabilities.resume,
    emit: emitSystem,
    resume: (session) => host.automaticResume(session),
    autoResumeInterrupted: () => k.autoResumeInterrupted,
    leadRefusal: (session) => lead.refusal(session),
  });
  const interruption = new SessionInterruption({
    replay,
    setStatus,
    emit: emitSystem,
    digest: (session) => host.dispatchDigest(session),
    stop: (session) => session.adapter.stop(session.handle!, makeContext(session)),
    autoResume: (session) => {
      if (k.autoResumeInterrupted || session.record.autoResumeOnLimit) recovery.schedule(session);
      return Promise.resolve({ ok: false });
    },
  });
  k.pforte?.setzeWeckruf((schluessel) => {
    for (const s of live.values()) {
      const modell = host.inferenzEndpoint(s);
      if (modell !== null && k.pforte?.schluessel(modell) === schluessel) host.scheduleDrain(s.record.id);
    }
  });
  const budget = new BudgetGuard(
    {
      session: (id) => live.get(id),
      sessions: () => live.values(),
      records: calls.list,
      emitSystem,
      park: calls.parkFor,
      setStatus,
      context: makeContext,
      persist: calls.persist,
    },
    k.dailyCapUsd,
    k.clock,
  );
  const flow = new ApprovalFlow(
    {
      session: (id) => live.get(id),
      emitSystem,
      emitPrompt: calls.emitPrompt,
      forAdapter: calls.withAttachments,
      rules,
      continueStopped: (session, input, actor) => host.continueStopped(session, input, actor),
      approvedTurnChoice: (session, input, actor, approvalId) => host.approvedTurnChoice(session, input, actor, approvalId),
      once: onceSessionOf(replay),
      context: makeContext,
      applyBudgetTopUp: (sessionId, usd, actor) => rt().applyBudgetTopUp(sessionId, usd, actor),
      createSession: (spec, actor) => calls.create(spec, actor, { allowSecrets: true }),
      stopSession: calls.stop,
      parkSession: (sessionId, actor) => rt().steer(sessionId, { kind: "park" }, actor),
      resolveWorkspaceSetup: (op, decidedByLabel) => host.resolveWorkspaceSetup(op, decidedByLabel),
      saveArtifact: (sessionId, path, actor) => rt().saveArtifact(sessionId, path, actor),
      lead,
    },
    k.approvals,
    k.operationStore,
  );
  if (k.toolGate) flow.useHumanGate(k.toolGate.approvals);
  const tools = k.toolGate && new ToolPermissions({ session: (id) => live.get(id), setStatus, emitEvents: calls.emitEvents }, k.operationStore, k.toolGate, k.createId);
  const heartbeatTimer = setInterval(() => void rt().runHeartbeatImpl(), k.heartbeatIntervalMs);
  heartbeatTimer.unref();

  return { activityTracker, rules, plans, planGuard, reviewTimer, recovery, interruption, budget, flow, tools, heartbeatTimer, lead };
}
