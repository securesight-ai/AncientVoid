/**
 * EPIC-P112 T112.52 — Konstruktor-Verdrahtung für SessionRuntime (N11).
 */
import type { HubLogger } from "@ancientvoid/contracts";
import { ApprovalFlow } from "./approval-flow.ts";
import { BudgetGuard } from "../domain/budget-guard.ts";
import { ToolPermissions, type ToolGate } from "./tool-permissions.ts";
import { SessionInterruption } from "./session-interruption.ts";
import { SessionRecovery } from "./session-recovery.ts";
import { SessionActivities } from "./session-activity.ts";
import { SessionQueries } from "./session-queries.ts";
import { SessionLaufzeit } from "./session-laufzeit.ts";
import { SessionNotifications } from "./session-notifications.ts";
import { SessionMetrics } from "./session-metrics.ts";
import { SessionArtifacts } from "./session-artifacts.ts";
import { SessionTitles } from "./session-titles.ts";
import { SessionHandover } from "./handover-session.ts";
import { INTERNAL_LEAD_MOVE, unboundLeadMove } from "./handover-lead.ts";
import { LeadMove } from "./handover-move.ts";
import { LeadRecover } from "./lead-recover.ts";
import { SessionEmit } from "./session-emit.ts";
import { SessionTurn } from "./session-turn.ts";
import { SessionRules } from "./session-rules.ts";
import { SessionSecondOpinion } from "./second-opinion.ts";
import { IsolatedTargetStarter } from "./isolated-target.ts";
import { onceSessionOf } from "./once-session.ts";
import { systemClock } from "./system-clock.ts";
import { DEFAULT_HEARTBEAT_MS, DEFAULT_STEER_WAIT_MS } from "../domain/session-state.ts";
import type { SessionsOptions } from "./sessions-options.ts";
import type { SessionRuntime } from "./session-runtime.ts";

function defaultConsoleLogger(prefix = ""): HubLogger {
  const tag = prefix ? `${prefix} ` : "";
  return {
    debug: (msg, fields) => console.log(`${tag}${msg}`, fields ?? ""),
    info: (msg, fields) => console.log(`${tag}${msg}`, fields ?? ""),
    warn: (msg, fields) => console.warn(`${tag}${msg}`, fields ?? ""),
    error: (msg, fields) => console.error(`${tag}${msg}`, fields ?? ""),
    child: (_fields) => defaultConsoleLogger(prefix),
  };
}

function createToolPermissions(
  rt: SessionRuntime,
  gate: ToolGate,
  createId: () => string,
): ToolPermissions {
  rt.flow.useHumanGate(gate.approvals);
  return new ToolPermissions(
    {
      session: (id) => rt.live.get(id),
      setStatus: (session, status) => rt.setStatus(session, status),
      emitEvents: (session, events) => rt.emitEvents(session, events),
    },
    rt.operationStore,
    gate,
    createId,
  );
}

/** Füllt Felder, UCs und Emit/Turn-Kollaborateure am Runtime-Kernel. */
export function bootstrapSessionRuntime(rt: SessionRuntime, opts: SessionsOptions): void {
  rt.laufzeit = new SessionLaufzeit();
  rt.live = rt.laufzeit.live;
  rt.steerQueue = rt.laufzeit.steerQueue;
  rt.inFlightInputs = rt.laufzeit.inFlightInputs;
  rt.draining = rt.laufzeit.draining;
  rt.uncertainQueue = rt.laufzeit.uncertainQueue;
  rt.frameSubscribers = rt.laufzeit.frameSubscribers;
  rt.usageByAdapter = rt.laufzeit.usageByAdapter;
  rt.recordingEvaluations = rt.laufzeit.recordingEvaluations;

  const db = opts.db;
  const store = opts.events;
  const registry = opts.adapters;
  rt.collaborators = opts.collaborators;
  const runner = opts.workers;
  const clock = opts.clock ?? systemClock;
  const heartbeatIntervalMs = opts.heartbeatIntervalMs ?? DEFAULT_HEARTBEAT_MS;
  const worktrees = opts.workplace ?? undefined;
  const approvals = opts.approvals ?? undefined;
  const dailyCapUsd = opts.dailyCapUsd ?? null;
  const reportingSinks = opts.reportingSinks ?? [];
  const observability = opts.observability ?? {};
  const mirrorDataDir = opts.mirrorDataDir ?? opts.collaborators.discovery.defaultOpencodeDataDir();

  rt.autoResumeInterrupted = observability.autoResumeInterrupted ?? true;
  rt.activityTracker = new SessionActivities({
    session: (id) => rt.live.get(id),
    emit: (session, kind, payload) => rt.emitSystem(session, kind, payload),
    working: (session) => rt.setStatus(session, "working"),
    settle: (session, code) =>
      rt.setStatus(session, "idle").then(() => rt.emitSystem(session, "session.turn_end", { code })),
    settleFailed: (session) => rt.setStatus(session, "error"),
  });
  // logger/store/registry are assigned below before recovery callbacks run.
  rt.logger = observability.logger ?? defaultConsoleLogger();
  rt.store = store;
  rt.registry = registry;
  rt.rules = new SessionRules({
    options: opts.sessionRules,
    replay: (id) => rt.store.replay(id),
    emit: (session, kind, payload) => rt.emitSystem(session, kind, payload),
    warn: (msg, fields) => rt.logger.warn(msg, fields),
  });
  rt.recovery = new SessionRecovery({
    error: (err) => rt.logger.error("automatic recovery failed", { err: String(err) }),
    events: (id) => rt.store.replay(id),
    declaration: (id) => rt.registry.get(id)?.capabilities.resume,
    emit: (session, kind, payload) => rt.emitSystem(session, kind, payload),
    resume: (session) => rt.automaticResume(session),
    autoResumeInterrupted: () => rt.autoResumeInterrupted,
    leadRefusal: (session) => rt.leadRefusal(session),
  });
  rt.interruption = new SessionInterruption({
    replay: (id) => rt.store.replay(id),
    setStatus: (session, status) => rt.setStatus(session, status),
    emit: (session, kind, payload) => rt.emitSystem(session, kind, payload),
    digest: (session) => rt.dispatchDigest(session),
    stop: (session) => session.adapter.stop(session.handle!, rt.makeContext(session)),
    autoResume: (session) => {
      if (rt.autoResumeInterrupted || session.record.autoResumeOnLimit) rt.recovery.schedule(session);
      return Promise.resolve({ ok: false });
    },
  });
  rt.defaultPermissionMode = opts.defaultPermissionMode ?? null;
  rt.mainSyncSettings = opts.mainSyncSettings ?? undefined;
  if (!opts.queue) throw new Error("SessionsOptions.queue fehlt — wireSessions / createSessionManager setzen createSessionQueue");
  rt.queue = opts.queue;
  rt.pforte = opts.pforte ?? undefined;
  rt.pforte?.setzeWeckruf((schluessel) => {
    for (const s of rt.live.values()) {
      const modell = rt.inferenzEndpoint(s);
      if (modell !== null && rt.pforte?.schluessel(modell) === schluessel) rt.scheduleDrain(s.record.id);
    }
  });
  rt.turnMetricStore = rt.collaborators.runs.turnMetrics(db);
  rt.mirrorDataDir = mirrorDataDir;
  rt.db = db;
  rt.runner = runner;
  if (!opts.repo) {
    throw new Error("SessionsOptions.repo fehlt — wireSessions / createSessionManager setzen SqliteSessionRepository");
  }
  rt.repo = opts.repo;
  if (!opts.pathExists) {
    throw new Error("SessionsOptions.pathExists fehlt — wireSessions / createSessionManager setzen session-fs");
  }
  const createId = opts.createId ?? (() => crypto.randomUUID());
  rt.queries = new SessionQueries({
    repo: rt.repo,
    live: rt.live,
    runner: rt.runner,
    store: rt.store,
    worktrees: worktrees ?? undefined,
    usageByAdapter: rt.usageByAdapter,
    turnMetricStore: rt.turnMetricStore,
    runs: rt.collaborators.runs,
    discovery: rt.collaborators.discovery,
    pathExists: opts.pathExists,
  });
  rt.worktrees = worktrees ?? undefined;
  rt.approvals = approvals ?? undefined;
  rt.workspaceServices = rt.collaborators.workspace.services;
  rt.workspaces = rt.collaborators.workspace.runtime;
  rt.manifestApprovals = rt.collaborators.workspace.manifestApprovals;
  rt.checkoutLeases = rt.collaborators.workspace.checkoutLeases;
  rt.operationStore = rt.collaborators.approvals.operations;
  rt.budget = new BudgetGuard(
    {
      session: (id) => rt.live.get(id),
      sessions: () => rt.live.values(),
      records: () => rt.list(),
      emitSystem: (session, kind, payload) => rt.emitSystem(session, kind, payload),
      park: (session, reason, actor) => rt.parkFor(session, reason, actor),
      setStatus: (session, status) => rt.setStatus(session, status),
      context: (session) => rt.makeContext(session),
      persist: (record) => rt.persist(record),
    },
    dailyCapUsd,
    clock,
  );
  rt.flow = new ApprovalFlow(
    {
      session: (id) => rt.live.get(id),
      emitSystem: (session, kind, payload) => rt.emitSystem(session, kind, payload),
      emitPrompt: (session, text, actor, attachments) => rt.emitPrompt(session, text, actor, attachments),
      forAdapter: (session, input) => rt.withAttachments(session, input),
      rules: rt.rules,
      continueStopped: (session, input, actor) => rt.continueStopped(session, input, actor),
      approvedTurnChoice: (session, input, actor, approvalId) => rt.approvedTurnChoice(session, input, actor, approvalId),
      once: onceSessionOf((id) => store.replay(id)),
      context: (session) => rt.makeContext(session),
      applyBudgetTopUp: (sessionId, usd, actor) => rt.applyBudgetTopUp(sessionId, usd, actor),
      createSession: (spec, actor) => rt.create(spec, actor, { allowSecrets: true }),
      stopSession: (sessionId, actor) => rt.stop(sessionId, actor),
      parkSession: (sessionId, actor) => rt.steer(sessionId, { kind: "park" }, actor),
      resolveWorkspaceSetup: (op, decidedByLabel) => rt.resolveWorkspaceSetup(op, decidedByLabel),
      saveArtifact: (sessionId, path, actor) => rt.saveArtifact(sessionId, path, actor),
      lead: rt.leadGuard,
    },
    approvals ?? undefined,
    rt.operationStore,
  );
  rt.reportingSinks = reportingSinks;
  rt.sessionSummary = opts.sessionSummary;
  rt.redactEvent = opts.redactEvent ?? ((event) => event);
  rt.injectedMakeContext = opts.makeContext;
  rt.metrics = observability.metrics;
  rt.recoveryBudgetMs = observability.recoveryBudgetMs ?? 3000;
  rt.automaticCompaction = observability.automaticCompaction ?? (() => false);
  rt.steerWaitMs = observability.steerWaitMs ?? DEFAULT_STEER_WAIT_MS;
  rt.heartbeatTimer = setInterval(() => void rt.runHeartbeatImpl(), heartbeatIntervalMs);
  rt.heartbeatTimer.unref();

  rt.workspaceApprovals = opts.workspaceApprovals ?? undefined;
  rt.tools = opts.toolPermissions ? createToolPermissions(rt, opts.toolPermissions, createId) : undefined;
  rt.titleModel = opts.aiTitles ?? undefined;
  rt.artifacts = opts.artifacts ?? undefined;

  rt.notificationsUC = new SessionNotifications({
    db: rt.db,
    collaborators: rt.collaborators,
    logger: rt.logger,
    sessionExists: (sessionId) => rt.get(sessionId) !== undefined,
    signale: rt.laufzeit.signale,
    store: rt.store,
    reportingSinks: rt.reportingSinks,
    sessionSummary: rt.sessionSummary,
    emitSystem: (session, kind, payload) => rt.emitSystem(session, kind, payload),
  });
  rt.handoverUC = new SessionHandover({
    live: rt.live,
    store: rt.store,
    list: () => rt.list(),
    secretHold: (prompt) => rt.secretHold(prompt),
    sessionOrigin: (record) => rt.sessionOrigin(record),
    stop: (sessionId, actor) => rt.stop(sessionId, actor),
    create: (spec, actor, options) => rt.create(spec, actor, options),
    emitEvents: (session, events) => rt.emitEvents(session, events),
    parkFor: (session, reason, actor) => rt.parkFor(session, reason, actor),
    leadMove: opts.leadMove === INTERNAL_LEAD_MOVE
      ? { moveLead: (id, request, actor) => rt.leadMoveUC.moveLead(id, request, actor), reclaim: (id) => rt.leadMoveUC.reclaim(id), isMoving: (id) => rt.leadMoveUC.isMoving(id) }
      : (opts.leadMove ?? unboundLeadMove),
    queued: (sessionId) => rt.queue.count(sessionId),
    // `queueFlowUC` entsteht erst in createSessionsService — gelesen wird es erst beim Aufruf.
    chainWork: (sessionId, work) => rt.queueFlowUC.chainWork(sessionId, work),
  });
  rt.metricsUC = new SessionMetrics({
    db: rt.db,
    store: rt.store,
    live: rt.live,
    recordingEvaluations: rt.recordingEvaluations,
    collaborators: rt.collaborators,
    list: () => rt.list(),
    get: (sessionId) => rt.get(sessionId),
    openStopped: (sessionId) => rt.openStopped(sessionId),
    emitSystem: (session, kind, payload) => rt.emitSystem(session, kind, payload),
  });
  rt.artifactsUC = new SessionArtifacts({
    artifacts: rt.artifacts,
    live: rt.live,
    store: rt.store,
    collaborators: rt.collaborators,
    get: (sessionId) => rt.get(sessionId),
    workdirOf: (sessionId) => rt.workdirOf(sessionId),
    emitSystem: (session, kind, payload) => rt.emitSystem(session, kind, payload),
    appendCold: (record, kind, payload) => rt.appendCold(record, kind, payload),
  });
  // EPIC-P117 T117.9: die Häfen der Zweitmeinung kommen aus der Composition; ohne sie bleibt die Fläche laut 501.
  rt.secondOpinionUC = opts.secondOpinion
    ? new SessionSecondOpinion({
        get: (id) => rt.get(id),
        replay: (id) => rt.store.replay(id),
        readBlobText: async (id, hash) => {
          try {
            return (await rt.store.readBlob(id, hash)).toString("utf8");
          } catch {
            return null; // unlesbar → Leerstelle im Entwurf, steht unter `missing`
          }
        },
        workdirOf: (id) => rt.workdirOf(id),
        featuresOf: (id) => rt.registry.get(id)?.capabilities.features ?? null,
        secretHold: (input) => rt.secretHold(input),
        journal: async (record, payload) => {
          const live = rt.live.get(record.id);
          if (live) await rt.emitSystem(live, "session.second_opinion", payload);
          else await rt.appendCold(record, "session.second_opinion", payload);
        },
        clock,
        ports: opts.secondOpinion,
      })
    : undefined;
  // EPIC-P117 T117.10 (ADR-0155 §3): der Start des isolierten Ziels — nur mit Häfen der Zweitmeinung, sonst laut 501 an der Fassade.
  rt.isolatedTargetUC = opts.secondOpinion
    ? new IsolatedTargetStarter({
        dirs: opts.secondOpinion.dirs,
        sha256: opts.secondOpinion.sha256,
        create: (spec, actor, options) => rt.create(spec, actor, options),
        featuresOf: (id) => rt.registry.get(id)?.capabilities.features ?? null,
        replay: (id) => rt.store.replay(id),
        get: (id) => rt.get(id),
        live: (id) => rt.live.get(id),
        emitSystem: (session, kind, payload) => rt.emitSystem(session, kind, payload),
        appendCold: (record, kind, payload) => rt.appendCold(record, kind, payload),
      })
    : undefined;
  rt.titlesUC = new SessionTitles({
    titleModel: rt.titleModel,
    store: rt.store,
    persist: (record) => rt.persist(record),
    emitSystem: (session, kind, payload) => rt.emitSystem(session, kind, payload),
    loggerWarn: (msg, fields) => rt.logger.warn(msg, fields),
  });
  if (opts.notifier) {
    const n = opts.notifier;
    rt.notificationListeners.push(typeof n === "function" ? n : (msg) => n.notify(msg));
  }
  rt.accessFile = opts.access?.file;
  rt.accessCommand = opts.access?.command;
  rt.accessNotices = rt.accessFile
    ? rt.collaborators.access.notices({
        file: rt.accessFile,
        told: (sessionId, kind, name) =>
          rt.db
            .prepare(
              "SELECT 1 FROM notifications WHERE session_id = ? AND kind = ? AND json_extract(params, '$.name') = ? LIMIT 1",
            )
            .get(sessionId, kind, name) !== undefined,
      })
    : undefined;

  // EPIC-P117 T117.14 (ADR-0155 §4): der Wechsel und sein Ausgleich — gelesen wird alles erst beim Aufruf, nachdem die Use-Cases stehen.
  const journal = async (sessionId: string, kind: string, payload: Record<string, unknown>) => {
    const session = rt.live.get(sessionId) ?? rt.openStopped(sessionId);
    if (session) return rt.emitSystem(session, kind, payload);
    const record = rt.get(sessionId);
    if (!record) throw new Error("unknown session");
    await rt.appendCold(record, kind, payload);
  };
  rt.leadMoveUC = new LeadMove({
    live: rt.live, store: rt.store, list: () => rt.list(), get: (id) => rt.get(id),
    queued: (sessionId) => rt.queue.count(sessionId), journal,
    create: (spec, actor, options) => rt.create(spec, actor, options), stop: (sessionId, actor) => rt.stop(sessionId, actor),
    archive: (sessionId, archived, actor) => rt.archive(sessionId, archived, actor), emitPrompt: (session, text, actor) => rt.emitPrompt(session, text, actor),
    launchAdapter: (session, spec, options) => rt.launchAdapter(session, spec, options),
    steerNow: (sessionId, input, actor, meta) => rt.steerUC.steerNow(sessionId, input, actor, meta),
    chainWork: (sessionId, work) => rt.queueFlowUC.chainWork(sessionId, work),
    claimDirectCheckout: (session) => rt.claimDirectCheckout(session), gateWorkspace: (session, baseSha, spec, actor) => rt.gateWorkspace(session, baseSha, spec, actor),
    settle: (sessionId) => rt.leadRecoverUC.settle(sessionId),
    ...(observability.leadMoveSteps ? { steps: observability.leadMoveSteps } : {}),
  });
  rt.leadRecoverUC = new LeadRecover({
    live: rt.live, store: rt.store, list: () => rt.list(), get: (id) => rt.get(id), journal,
    archive: (sessionId, archived, actor) => rt.archive(sessionId, archived, actor),
    inProgress: (sessionId) => rt.leadMoveUC.isMoving(sessionId),
  });
  rt.emitUC = new SessionEmit({
    rules: rt.rules,
    store: rt.store,
    repo: rt.repo,
    logger: rt.logger,
    metrics: rt.metrics,
    redactEvent: rt.redactEvent,
    accessNotices: rt.accessNotices,
    usageByAdapter: rt.usageByAdapter,
    artifacts: rt.artifacts,
    budget: rt.budget,
    operationStore: rt.operationStore,
    workspaceApprovals: rt.workspaceApprovals,
    approvals: rt.approvals,
    notificationsUC: rt.notificationsUC,
    artifactsUC: rt.artifactsUC,
    titlesUC: rt.titlesUC,
    recordTurnMetrics: (sessionId) => rt.queries.recordTurnMetrics(sessionId),
    failWorkspace: (s, h, b, f) => rt.failWorkspace(s, h, b, f),
    gebeInferenzFrei: (s) => rt.gebeInferenzFrei(s),
    scheduleDrain: (id) => rt.scheduleDrain(id),
  });

  rt.turnUC = new SessionTurn({
    logger: rt.logger,
    store: rt.store,
    runner: rt.runner,
    tools: rt.tools,
    automaticCompaction: () => rt.automaticCompaction(),
    injectedMakeContext: rt.injectedMakeContext,
    shuttingDown: () => rt.shuttingDown,
    activityTracker: rt.activityTracker,
    interruption: rt.interruption,
    persist: (record) => rt.persist(record),
    emitEvents: (s, e) => rt.emitEvents(s, e),
    handleEmitFailure: (s, ev, err) => rt.emitUC.handleEmitFailure(s, ev, err),
    publishFrame: (s, f) => rt.eventsUC.publishFrame(s, f),
    emitSystem: (s, k, p) => rt.emitSystem(s, k, p),
    setStatus: (s, st) => rt.setStatus(s, st),
    canDrain: (s) => rt.canDrain(s),
    scheduleDrain: (id) => rt.scheduleDrain(id),
    getSteerUC: () => rt.steerUC,
  });
}
