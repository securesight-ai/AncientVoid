/** EPIC-P112 T112.128 — Abfragen, Ereignisstrom, Meldungen, Artefakte, Titel und der Zug des Sessions-Kerns. */
import { SessionArtifacts } from "../features/sessions/application/session-artifacts.ts";
import { SessionEmit } from "../features/sessions/application/session-emit.ts";
import { SessionMetrics } from "../features/sessions/application/session-metrics.ts";
import { SessionNotifications } from "../features/sessions/application/session-notifications.ts";
import { SessionQueries } from "../features/sessions/application/session-queries.ts";
import type { SessionRuntimeHost } from "../features/sessions/application/session-runtime.ts";
import { SessionTitles } from "../features/sessions/application/session-titles.ts";
import { SessionTurn } from "../features/sessions/application/session-turn.ts";
import type { SessionsOptions } from "../features/sessions/application/sessions-options.ts";
import type { SessionKernelCalls } from "./session-kernel-calls.ts";
import type { SessionKernelControl } from "./session-kernel-control.ts";
import type { SessionKernelPorts } from "./session-kernel-ports.ts";

export function wireSessionProjection(k: SessionKernelPorts, calls: SessionKernelCalls, host: SessionRuntimeHost, control: SessionKernelControl, opts: SessionsOptions) {
  const { store, repo, logger, metrics, collaborators, artifacts } = k;
  const { live, usageByAdapter } = k.state;
  // EPIC-P95 (AC-P95-10): der letzte Stand vor dem Neustart, mit seinem alten Zeitpunkt.
  for (const [id, snapshot] of opts.usageSnapshots?.load() ?? []) if (!usageByAdapter.has(id)) usageByAdapter.set(id, snapshot);
  const { get, list, require, persist, emitSystem, emitEvents, setStatus, appendCold } = calls;

  const queries = new SessionQueries({
    repo, live, store, usageByAdapter,
    runner: k.runner,
    worktrees: k.worktrees,
    turnMetricStore: k.turnMetricStore,
    runs: collaborators.runs,
    discovery: collaborators.discovery,
    pathExists: opts.pathExists,
  });
  const notificationsUC = new SessionNotifications({
    notifications: k.notifications,
    collaborators, logger, store, emitSystem,
    sessionExists: (sessionId) => get(sessionId) !== undefined,
    signale: k.state.signale,
    reportingSinks: opts.reportingSinks ?? [],
    sessionSummary: opts.sessionSummary,
  });
  if (opts.notifier) {
    const n = opts.notifier;
    notificationsUC.onNotification(typeof n === "function" ? n : (msg) => n.notify(msg));
  }
  const metricsUC = new SessionMetrics({
    repo, store, live, collaborators, list, get, emitSystem,
    recordingEvaluations: k.state.recordingEvaluations,
    openStopped: calls.openStopped,
  });
  const artifactsUC = new SessionArtifacts({ artifacts, live, store, collaborators, get, emitSystem, workdirOf: calls.workdirOf, appendCold: calls.appendCold, freigegebeneWurzeln: opts.artifactImportRoots ?? [] });
  const titlesUC = new SessionTitles({
    titleModel: opts.aiTitles ?? undefined, store, persist, emitSystem, loggerWarn: (msg, fields) => logger.warn(msg, fields),
    require, live: (sessionId) => live.get(sessionId), openStopped: (sessionId) => host.openStopped(sessionId),
    chainWork: (sessionId, work) => host.queueFlow.chainWork(sessionId, work),
    ...(opts.chatProject ? { mayRetitle: (record) => record.project === opts.chatProject } : {}),
  });

  // EPIC-P124 T124.4: how a session hears that a proposal ended outside its own turn (stored and probed, or rejected).
  k.access?.proposals?.bind({
    tell: async (sessionId, event) => {
      const kind = typeof event.payload.kind === "string" ? event.payload.kind : "system";
      const session = live.get(sessionId);
      if (session) return emitSystem(session, kind, event.payload, event.summary);
      const record = get(sessionId);
      if (record) await appendCold(record, kind, event.payload, event.summary);
    },
  });
  const emitUC = new SessionEmit({
    store, repo, logger, metrics, usageByAdapter, usageSnapshots: opts.usageSnapshots, artifacts, notificationsUC, artifactsUC, titlesUC,
    rules: control.rules,
    plans: control.plans,
    planGuard: control.planGuard,
    reviewTimer: control.reviewTimer,
    budget: control.budget,
    redactEvent: k.redactEvent,
    accessNotices: k.access && collaborators.access.notices({
      file: k.access.file,
      told: (sessionId, kind, name) => k.notifications.told(sessionId, kind, name),
      ...(k.access.proposals ? { proposals: k.access.proposals } : {}),
    }),
    operationStore: k.operationStore,
    workspaceApprovals: k.workspaceApprovals,
    approvals: k.approvals,
    recordTurnMetrics: (sessionId) => queries.recordTurnMetrics(sessionId),
    failWorkspace: (session, manifestHash, baseSha, failure) => host.failWorkspace(session, manifestHash, baseSha, failure),
    gebeInferenzFrei: (session) => host.gebeInferenzFrei(session),
    scheduleDrain: (id) => host.scheduleDrain(id),
  });
  const turnUC = new SessionTurn({
    logger, store, persist, emitEvents, emitSystem, setStatus,
    runner: k.runner,
    tools: control.tools,
    automaticCompaction: k.automaticCompaction,
    injectedMakeContext: opts.makeContext,
    shuttingDown: () => k.state.shuttingDown,
    activityTracker: control.activityTracker,
    planGuard: control.planGuard,
    interruption: control.interruption,
    handleEmitFailure: (session, event, err) => emitUC.handleEmitFailure(session, event, err),
    publishFrame: (session, frame) => host.events.publishFrame(session, frame),
    canDrain: (session) => host.canDrain(session),
    scheduleDrain: (id) => host.scheduleDrain(id),
    getSteerUC: () => host.steerUC,
  });

  return { queries, notificationsUC, metricsUC, artifactsUC, titlesUC, emitUC, turnUC };
}
