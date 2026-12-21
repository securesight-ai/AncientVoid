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
import type { SessionKernel } from "./session-kernel.ts";

export function wireSessionWorkspace({ k, calls, control, host, projection }: SessionKernel, opts: SessionsOptions) {
  const { pathExists, purgeSessionFiles, readNativeIdFromWorkerLog, terminateSessionProcesses } = opts;
  const { createId } = k;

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
    emitEvents: calls.emitEvents,
    setStatus: calls.setStatus,
    workdirOf: calls.workdirOf,
    openStopped: (id): LiveSession | undefined => open.openStopped(id),
    emitPrompt: (s, t, a, at) => emitPrompt(s, t, a, at),
    withAttachments: (s, i) => withAttachments(s, i),
    withAccessHint: calls.withAccessHint, rules: control.rules,
    emitMainSyncBaseEvent: calls.emitMainSyncBaseEvent,
    makeContext: calls.makeContext,
    secretHold: calls.secretHold,
    chainWork: (id, w) => host.queueFlow.chainWork(id, w),
    stop: (id, a) => halt.stopNow(id, a), lead: control.lead, // läuft in der Kette (deleteNow/archiveNow) · EPIC-P117 T117.14
    pathExists, createId, purgeSessionFiles, terminateSessionProcesses,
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
    withAttachments: (s, i) => withAttachments(s, i),
    workspaceBlocked: (s): string | null => workspace.workplaceUC.workspaceBlocked(s),
    claimDirectCheckout: (s) => workspace.workplaceUC.claimDirectCheckout(s),
    runWorkspaceSetup: (s, m, h, b, a, k) => workspace.workplaceUC.runWorkspaceSetup(s, m, h, b, a, k),
    mainSyncSettings: k.mainSyncSettings, rules: control.rules, makeContext: calls.makeContext, lead: control.lead, // EPIC-P117 T117.14
  });

  async function emitPrompt(s: LiveSession, text: string, actor?: string, attachments?: readonly PromptAttachment[]): Promise<void> {
    if (!s.record.handoverFrom) {
      if (!s.record.title) s.record.title = sessionTitle(text);
      s.record.originIntent ??= await calls.sessionOrigin(s.record) ?? originFromPrompt(text);
    }
    s.titlePrompt ??= text;
    const refs = attachments?.map((a) => ({ id: a.id, name: a.name, mimeType: a.mimeType, kind: a.kind, bytes: a.bytes, method: a.method }));
    await calls.emitEvents(s, [{
      type: "user",
      summary: text.slice(0, 200) || `${refs?.length ?? 0} Anhang/Anhänge`,
      payload: { kind: "session.prompt", text, actor: actor ?? null, ...(refs && refs.length > 0 ? { attachments: refs } : {}) },
    }]);
  }

  function withAttachments<T extends { text: string; attachments?: PromptAttachment[] | undefined }>(s: LiveSession, input: T): T {
    if (!input.attachments || input.attachments.length === 0) return input;
    const f = k.registry.get(s.record.adapter)?.capabilities.features;
    if (f?.images || f?.files) return input;
    const { attachments, ...rest } = input;
    return { ...rest, text: promptWithAttachments(input.text, attachments) } as T;
  }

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
