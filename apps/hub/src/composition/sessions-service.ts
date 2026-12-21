/** EPIC-P112 T112.126 — Session-Rückwege sind erst nach dem synchronen Aufbau aktiv. */
import type { SessionsFacade, SessionsService } from "../features/sessions/application/sessions-service.ts";
import type { SessionsOptions } from "../features/sessions/application/sessions-options.ts";
import type { SessionRecord as SessionRecordContract } from "@ancientvoid/contracts";
import { SessionApprovals } from "../features/sessions/application/session-approvals.ts";
import { SessionEvents } from "../features/sessions/application/session-events.ts";
import { SessionLifecycle } from "../features/sessions/application/session-lifecycle.ts";
import { SessionRecoveryOps } from "../features/sessions/application/recover-sessions.ts";
import { SessionSteering } from "../features/sessions/application/steer-session.ts";
import type { SessionRuntimeHost } from "../features/sessions/application/session-runtime.ts";
import { actorKind } from "@ancientvoid/contracts";
import { buildSessionKernel } from "./session-kernel.ts";
import { wireSessionWorkspace } from "./session-workspace.ts";
import { wireSessionDelivery } from "./session-delivery.ts";

export function createSessionsService(opts: SessionsOptions): SessionsService {
  const host: SessionRuntimeHost = {
    get events() { return eventsUC; },
    get approvals() { return approvalsUC; },
    get steerUC() { return steer; },
    get queueFlow() { return queueFlow; },
    runHeartbeat: () => heartbeatUC.run(),
    automaticResume: (s) => resume.automaticResume(s),
    dispatchDigest: (s) => projection.notificationsUC.dispatchDigest(s),
    inferenzEndpoint: (s) => queueFlow.inferenzEndpoint(s),
    scheduleDrain: (id) => queueFlow.scheduleDrain(id),
    parkFor: (s, r, a) => halt.parkFor(s, r as SessionRecordContract["parkReason"], a),
    emitPrompt: (s, t, a, at) => ports.emitPrompt(s, t, a, at),
    withAttachments: (s, i) => ports.withAttachments(s, i),
    continueStopped: (s, i, a) => open.continueStopped(s, i, a),
    approvedTurnChoice: (s, i, a, approvalId) => queueFlow.chainWork(s.record.id, () => steer.steerNow(s.record.id, i, a, { approvalId })),
    create: (s, a, o) => lifecycleUC.start.execute(s, a, o),
    stop: (id, a) => lifecycleUC.stop.execute(id, a),
    steer: (id, i, a, m) => steeringUC.steer.execute(id, i, a, m),
    resolveWorkspaceSetup: (op, d) => workspace.workplaceUC.resolveWorkspaceSetup(op, d),
    launchAdapter: (s, spec, options) => workspace.startUC.launchAdapter(s, spec, options), // EPIC-P117 T117.14
    archive: (id, archived, actor) => lifecycleUC.archive.execute(id, archived, actor), claimDirectCheckout: (s) => workspace.workplaceUC.claimDirectCheckout(s),
    gateWorkspace: (s, baseSha, spec, actor) => workspace.workplaceUC.gateWorkspace(s, baseSha, spec, actor),
    openStopped: (id) => open.openStopped(id),
    failWorkspace: (s, h, b, f) => workspace.workplaceUC.failWorkspace(s, h, b, f),
    canDrain: (s) => queueFlow.canDrain(s),
    gebeInferenzFrei: (s) => queueFlow.gebeInferenzFrei(s),
  };
  const kernel = buildSessionKernel(host, opts);
  const { rt, k, control, projection } = kernel;

  const ports = wireSessionWorkspace(kernel, opts);
  const { workspace, open, halt } = ports;
  const { resume, recoverUC, heartbeatUC, steer, queueFlow } = wireSessionDelivery(kernel, opts, ports);
  const lifecycleUC = new SessionLifecycle({
    create: (s, a, o) => workspace.startUC.create(s, a, o),
    delete: (id, a) => workspace.archiveUC.delete(id, a),
    archive: (id, ar, a) => workspace.archiveUC.archive(id, ar, a),
    setArchived: (id, ar) => workspace.archiveUC.setArchived(id, ar),
    setMeta: (id, m) => workspace.archiveUC.setMeta(id, m),
    setAutoResumeOnLimit: (id, on, a) => workspace.archiveUC.setAutoResumeOnLimit(id, on, a),
    resume: (id, a, release) => resume.resume(id, a, release),
    repair: (id, a) => resume.repair(id, a),
    park: (id, a) => halt.park(id, a),
    stop: (id, a) => halt.stop(id, a),
  });
  const steeringUC = new SessionSteering({
    steer: (id, i, a, m) => steer.steer(id, i, a, m),
    queued: (id) => queueFlow.queued(id),
    sendQueuedNow: (id, qid, a) => queueFlow.sendQueuedNow(id, qid, a),
    unqueue: (id, qid, a) => queueFlow.unqueue(id, qid, a),
    editQueued: (id, qid, p, a, o) => queueFlow.editQueued(id, qid, p, a, o),
  });
  const approvalsUC = new SessionApprovals({ flow: control.flow, budget: control.budget, tools: () => control.tools });
  const eventsUC = new SessionEvents({
    openStopped: (id) => open.openStopped(id),
    liveGet: (id) => k.state.live.get(id),
    sessionExists: (id) => rt.get(id) !== undefined,
    emitEvents: (s, e) => rt.emitEvents(s, e),
    storeNotification: (id, d, a) => rt.storeNotification(id, d, a),
    logger: k.logger, metrics: k.metrics,
    frameSubscribers: k.state.frameSubscribers,
    notificationListeners: projection.notificationsUC.listeners,
  });
  const recoveryUC = new SessionRecoveryOps({
    recoverAll: () => recoverUC.recoverAll(),
    shutdown: (o) => halt.shutdown(o),
    runHeartbeat: () => heartbeatUC.run(),
  });

  const facade: SessionsFacade = {
    sessionRulesView: () => control.rules.view(),
    setProgressProjects: (projects) => control.rules.setProjects(projects),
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
    mainSyncApply: (id, o) => workspace.mainSyncUC.apply(id, o),
    mainSyncCheck: (id) => workspace.mainSyncUC.check(id),
    mainSyncCandidates: () => workspace.mainSyncUC.candidates(),
    workspaceService: (id, sid) => workspace.workplaceUC.workspaceService(id, sid),
    workspaceServiceLogs: (id, sid) => workspace.workplaceUC.workspaceServiceLogs(id, sid),
    workspaceStatus: (id) => workspace.workplaceUC.workspaceStatus(id),
    workplacePreview: (p) => workspace.workplaceUC.workplacePreview(p),
    workplaceStatus: (id) => workspace.workplaceUC.workplaceStatus(id),
    retryWorkspaceSetup: (id, a) => workspace.workplaceUC.retryWorkspaceSetup(id, a),
    applyToProject: (id, a) => workspace.workplaceUC.applyToProject(id, a),
    refreshMirror: (id) => workspace.mirrorUC.refresh(id),
    async suggestFocus(sessionId, actor) {
      if (actorKind(actor) !== "human" && actorKind(actor) !== "fleet") {
        throw new Error("Nur Menschen dürfen einen Fokus vorschlagen lassen.");
      }
      const original = rt.require(sessionId);
      const currentFocus = JSON.stringify(original.focus ?? null);
      const title = await rt.requestFocusTitle(sessionId);
      if (!title) throw new Error("Kein Fokusvorschlag verfügbar");
      return queueFlow.chainWork(sessionId, async () => {
        const live = k.state.live.get(sessionId) ?? open.openStopped(sessionId);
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
