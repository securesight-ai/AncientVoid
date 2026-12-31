import type { SessionsOptions } from "../features/sessions/application/sessions-options.ts";
import type { LiveSession } from "../features/sessions/domain/session-state.ts";
import { SessionHalt } from "../features/sessions/application/session-halt.ts";
import { SessionOpen } from "../features/sessions/application/session-open.ts";
import { SessionPrompt } from "../features/sessions/application/session-prompt.ts";
import { SessionWorkspaceGroup } from "../features/sessions/application/session-workspace-group.ts";
import type { SessionKernel } from "./session-kernel.ts";

export function wireSessionWorkspace({ k, calls, control, host, projection }: SessionKernel, opts: SessionsOptions) {
  const { pathExists, purgeSessionFiles, readNativeIdFromWorkerLog, terminateSessionProcesses } = opts;
  const { createId } = k;

  const prompt = new SessionPrompt({
    sessionOrigin: calls.sessionOrigin,
    emitEvents: calls.emitEvents,
    featuresOf: (adapter) => k.registry.get(adapter)?.capabilities.features,
    clearDone: (session) => workspace.archiveUC.clearDone(session),
  });
  const emitPrompt: SessionKernel["calls"]["emitPrompt"] = (s, t, a, at) => prompt.emit(s, t, a, at);
  const withAttachments: SessionKernel["calls"]["withAttachments"] = (s, i) => prompt.forAdapter(s, i);

  const workspace: SessionWorkspaceGroup = new SessionWorkspaceGroup({
    live: k.state.live, store: k.store, registry: k.registry, repo: k.repo,
    queue: k.queue, uncertainQueue: k.state.uncertainQueue, inFlightInputs: k.state.inFlightInputs,
    collaborators: k.collaborators, logger: k.logger, metrics: k.metrics,
    worktrees: k.worktrees, workspaces: k.workspaces, workspaceServices: k.workspaceServices,
    manifestApprovals: k.manifestApprovals, checkoutLeases: k.checkoutLeases,
    operationStore: k.operationStore, approvals: k.approvals,
    workspaceApprovals: k.workspaceApprovals, mainSyncSettings: k.mainSyncSettings,
    defaultPermissionMode: k.defaultPermissionMode, mirrorDataDir: k.mirrorDataDir,
    recovery: control.recovery, interruption: control.interruption,
    get: calls.get, require: calls.require,
    persist: calls.persist,
    emitSystem: calls.emitSystem,
    appendCold: calls.appendCold,
    emitEvents: calls.emitEvents,
    setStatus: calls.setStatus,
    workdirOf: calls.workdirOf,
    openStopped: (id): LiveSession | undefined => open.openStopped(id),
    emitPrompt,
    withAttachments,
    withAccessHint: calls.withAccessHint, rules: control.rules,
    emitMainSyncBaseEvent: calls.emitMainSyncBaseEvent,
    makeContext: calls.makeContext,
    secretHold: calls.secretHold,
    chainWork: (id, w) => host.queueFlow.chainWork(id, w),
    stop: (id, a) => halt.stopNow(id, a), lead: control.lead, // läuft in der Kette (deleteNow/archiveNow) · EPIC-P117 T117.14
    pathExists, createId, engineHold: k.engineHold, purgeSessionFiles, terminateSessionProcesses,
    purgeSessionArtifacts: opts.artifacts?.purgeSession?.bind(opts.artifacts),
    revokeToken: opts.tokens?.revoke.bind(opts.tokens),
  });

  const open: SessionOpen = new SessionOpen({
    live: k.state.live, store: k.store, registry: k.registry, worktrees: k.worktrees,
    collaborators: k.collaborators, isShuttingDown: () => k.state.shuttingDown,
    pathExists, readNativeIdFromWorkerLog,
    get: calls.get, setStatus: calls.setStatus,
    emitSystem: calls.emitSystem,
    emitMainSyncBaseEvent: calls.emitMainSyncBaseEvent,
    withAttachments,
    workspaceBlocked: (s): string | null => workspace.workplaceUC.workspaceBlocked(s),
    claimDirectCheckout: (s) => workspace.workplaceUC.claimDirectCheckout(s),
    runWorkspaceSetup: (s, m, h, b, a, k) => workspace.workplaceUC.runWorkspaceSetup(s, m, h, b, a, k),
    mainSyncSettings: k.mainSyncSettings, rules: control.rules, makeContext: calls.makeContext, lead: control.lead, // EPIC-P117 T117.14
  });

  const halt: SessionHalt = new SessionHalt({
    live: k.state.live, queue: k.queue, uncertainQueue: k.state.uncertainQueue, store: k.store,
    registry: k.registry, worktrees: k.worktrees, workspaceServices: k.workspaceServices,
    checkoutLeases: k.checkoutLeases, recovery: control.recovery, metrics: k.metrics,
    logger: k.logger, setShuttingDown: (v) => { k.state.shuttingDown = v; },
    heartbeatTimer: control.heartbeatTimer, makeContext: calls.makeContext,
    setStatus: calls.setStatus,
    emitSystem: calls.emitSystem,
    dispatchDigest: (s) => projection.notificationsUC.dispatchDigest(s),
    teardownWorkspaceOnce: (id, a) => workspace.workplaceUC.teardownWorkspaceOnce(id, a),
  });

  return { open, workspace, halt, emitPrompt, withAttachments, createId };
}
