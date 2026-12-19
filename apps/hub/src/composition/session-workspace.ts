import type { PromptAttachment } from "@ancientvoid/contracts";
import { promptWithAttachments } from "@ancientvoid/contracts";
import type { SessionsOptions } from "../features/sessions/application/sessions-options.ts";
import {
  type LiveSession,
  sessionTitle,
  originFromPrompt,
} from "../features/sessions/domain/session-state.ts";
import { SessionHalt } from "../features/sessions/application/session-halt.ts";
import { SessionOpen } from "../features/sessions/application/session-open.ts";
import { SessionWorkspaceGroup } from "../features/sessions/application/session-workspace-group.ts";
import type { SessionRuntime } from "../features/sessions/application/session-runtime.ts";

export function wireSessionWorkspace(rt: SessionRuntime, opts: SessionsOptions) {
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

  const workspace: SessionWorkspaceGroup = new SessionWorkspaceGroup({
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
    openStopped: (id): LiveSession | undefined => open.openStopped(id),
    emitPrompt: (s, t, a, at) => emitPrompt(s, t, a, at),
    withAttachments: (s, i) => withAttachments(s, i),
    withAccessHint: (s, o, p) => rt.withAccessHint(s, o, p), rules: rt.rules,
    emitMainSyncBaseEvent: (s, b) => rt.emitMainSyncBaseEvent(s, b),
    makeContext: (s) => rt.makeContext(s),
    secretHold: (p) => rt.secretHold(p),
    chainWork: (id, w) => rt.queueFlowUC.chainWork(id, w),
    stop: (id, a) => halt.stopNow(id, a), lead: rt.leadGuard, // läuft in der Kette (deleteNow/archiveNow) · EPIC-P117 T117.14
    pathExists, createId, purgeSessionFiles, terminateSessionProcesses,
    purgeSessionArtifacts: opts.artifacts?.purgeSession?.bind(opts.artifacts),
    revokeToken: opts.tokens?.revoke.bind(opts.tokens),
  });

  const open: SessionOpen = new SessionOpen({
    live: rt.live, store: rt.store, registry: rt.registry, worktrees: rt.worktrees,
    collaborators: rt.collaborators, isShuttingDown: () => rt.shuttingDown,
    pathExists, readNativeIdFromWorkerLog,
    get: (id) => rt.get(id), setStatus: (s, st) => rt.setStatus(s, st),
    emitSystem: (s, k, p) => rt.emitSystem(s, k, p),
    emitMainSyncBaseEvent: (s, b) => rt.emitMainSyncBaseEvent(s, b),
    withAttachments: (s, i) => withAttachments(s, i),
    workspaceBlocked: (s): string | null => workspace.workplaceUC.workspaceBlocked(s),
    claimDirectCheckout: (s) => workspace.workplaceUC.claimDirectCheckout(s),
    runWorkspaceSetup: (s, m, h, b, a, k) => workspace.workplaceUC.runWorkspaceSetup(s, m, h, b, a, k),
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

  const halt: SessionHalt = new SessionHalt({
    live: rt.live, queue: rt.queue, uncertainQueue: rt.uncertainQueue, store: rt.store,
    registry: rt.registry, worktrees: rt.worktrees, workspaceServices: rt.workspaceServices,
    checkoutLeases: rt.checkoutLeases, recovery: rt.recovery, metrics: rt.metrics,
    logger: rt.logger, setShuttingDown: (v) => { rt.shuttingDown = v; },
    heartbeatTimer: rt.heartbeatTimer, makeContext: (s) => rt.makeContext(s),
    setStatus: (s, st) => rt.setStatus(s, st),
    emitSystem: (s, k, p) => rt.emitSystem(s, k, p),
    dispatchDigest: (s) => rt.notificationsUC.dispatchDigest(s),
    teardownWorkspaceOnce: (id, a) => workspace.workplaceUC.teardownWorkspaceOnce(id, a),
  });

  return { open, workspace, halt, emitPrompt, withAttachments, createId };
}
