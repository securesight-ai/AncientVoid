/**
 * EPIC-P112 T112.52 — Gruppe W/L-Verdrahtung ohne extends.
 * I/O nur über injizierte Ports (N6 / application-ohne-io).
 */
import type {
  Ack,
  AdapterContext,
  EmittedEvent,
  HubLogger,
  HubMetrics,
  MainSyncSettings,
  PromptAttachment,
  SessionRecord,
  SessionStatus,
} from "@ancientvoid/contracts";
import type { LiveSession } from "../domain/session-state.ts";
import type {
  WorktreeBasis,
  Workplace,
  WorkspaceLaufzeit,
  WorkspaceDienste,
  ManifestZustimmungen,
  CheckoutLeases,
  OperationsJournal,
  ApprovalGate,
} from "./workspace-ports.ts";
import type {
  AdapterPort,
  EventLog,
  GeheimnisGehalten,
  SessionCollaborators,
  SessionRepository,
} from "./ports.ts";
import type { SessionQueue } from "../domain/session-queue.ts";
import type { SessionInterruption } from "./session-interruption.ts";
import type { SessionRecovery } from "./session-recovery.ts";
import type { EngineHold } from "./engine-hold.ts";
import type { SessionRules } from "./session-rules.ts";
import type { LeadGuard } from "./lead-guard.ts";
import { SessionWorkplace } from "./session-workplace.ts";
import { SessionMainSync } from "./session-main-sync.ts";
import { SessionMirror } from "./session-mirror.ts";
import { SessionStart } from "./start-session.ts";
import { SessionArchive } from "./archive-session.ts";

export interface SessionWorkspaceGroupDeps {
  live: Map<string, LiveSession>;
  store: EventLog;
  registry: AdapterPort;
  repo: SessionRepository;
  queue: SessionQueue;
  uncertainQueue: Set<string>;
  inFlightInputs: Map<string, Set<string>>;
  collaborators: SessionCollaborators;
  logger: HubLogger;
  metrics: HubMetrics | undefined;
  worktrees: Workplace | undefined;
  workspaces: WorkspaceLaufzeit;
  workspaceServices: WorkspaceDienste;
  manifestApprovals: ManifestZustimmungen;
  checkoutLeases: CheckoutLeases;
  operationStore: OperationsJournal;
  approvals: ApprovalGate | undefined;
  workspaceApprovals: ApprovalGate | undefined;
  mainSyncSettings: ((projectPath: string) => MainSyncSettings) | undefined;
  defaultPermissionMode: string | null;
  mirrorDataDir: string;
  recovery: SessionRecovery;
  interruption: SessionInterruption;
  get: (sessionId: string) => SessionRecord | undefined;
  require: (sessionId: string) => SessionRecord;
  persist: (record: SessionRecord) => void;
  appendCold: (record: SessionRecord, kind: string, payload: Record<string, unknown>) => Promise<void>;
  emitSystem: (
    session: LiveSession,
    kind: string,
    payload: Record<string, unknown>,
  ) => Promise<void>;
  emitEvents: (session: LiveSession, events: EmittedEvent[]) => Promise<void>;
  setStatus: (session: LiveSession, status: SessionStatus) => Promise<void>;
  workdirOf: (sessionId: string) => string | undefined;
  openStopped: (sessionId: string) => LiveSession | undefined;
  emitPrompt: (
    session: LiveSession,
    text: string,
    actor?: string,
    attachments?: readonly PromptAttachment[],
  ) => Promise<void>;
  withAttachments: <
    T extends { text: string; attachments?: PromptAttachment[] | undefined },
  >(
    session: LiveSession,
    input: T,
  ) => T;
  withAccessHint: (
    session: LiveSession,
    original: string,
    prompt: string,
  ) => string;
  rules: SessionRules;
  emitMainSyncBaseEvent: (
    session: LiveSession,
    base: WorktreeBasis,
  ) => Promise<void>;
  makeContext: (session: LiveSession) => AdapterContext;
  secretHold: (prompt: string | null | undefined) => GeheimnisGehalten | null;
  chainWork: <T>(sessionId: string, work: () => Promise<T>) => Promise<T>;
  stop: (sessionId: string, actor?: string) => Promise<Ack>;
  pathExists: (path: string) => boolean;
  createId: () => string;
  engineHold: EngineHold | undefined;
  lead: LeadGuard; // EPIC-P117 T117.14: der Führungswächter (ADR-0155 §4) für den Start des Ziels
  purgeSessionFiles: (sessionId: string) => Promise<void>;
  terminateSessionProcesses: (sessionId: string, worktreePath: string) => Promise<number[]>;
  purgeSessionArtifacts?: ((sessionId: string) => Promise<void>) | undefined;
  revokeToken?: ((label: string) => number) | undefined;
}

/** Hält die W/L-Use-Cases; öffentliche Methoden delegiert die Fassade. */
export class SessionWorkspaceGroup {
  readonly workplaceUC: SessionWorkplace;
  readonly mainSyncUC: SessionMainSync;
  readonly mirrorUC: SessionMirror;
  readonly startUC: SessionStart;
  readonly archiveUC: SessionArchive;

  constructor(deps: SessionWorkspaceGroupDeps) {
    this.workplaceUC = new SessionWorkplace({
      live: deps.live,
      store: deps.store,
      worktrees: deps.worktrees,
      mainBranchInfo: deps.worktrees?.mainBranchInfo?.bind(deps.worktrees),
      workspaces: deps.workspaces,
      workspaceServices: deps.workspaceServices,
      manifestApprovals: deps.manifestApprovals,
      checkoutLeases: deps.checkoutLeases,
      approvals: deps.approvals,
      workspaceApprovals: deps.workspaceApprovals,
      collaborators: deps.collaborators,
      operationStore: deps.operationStore,
      logger: deps.logger,
      pathExists: deps.pathExists,
      get: deps.get,
      emitSystem: deps.emitSystem,
      setStatus: deps.setStatus,
      workdirOf: deps.workdirOf,
      openStopped: deps.openStopped,
      launchAdapter: (session, startSpec) =>
        this.startUC.launchAdapter(session, startSpec),
    });
    this.mainSyncUC = new SessionMainSync({
      live: deps.live,
      store: deps.store,
      collaborators: deps.collaborators,
      mainSyncSettings: deps.mainSyncSettings,
      emitSystem: deps.emitSystem,
    });
    this.mirrorUC = new SessionMirror({
      live: deps.live,
      store: deps.store,
      collaborators: deps.collaborators,
      mirrorDataDir: deps.mirrorDataDir,
      logger: deps.logger,
      createId: deps.createId,
      get: deps.get,
      persist: deps.persist,
      emitSystem: deps.emitSystem,
      emitEvents: deps.emitEvents,
    });
    this.startUC = new SessionStart({
      live: deps.live,
      store: deps.store,
      registry: deps.registry,
      worktrees: deps.worktrees,
      checkoutLeases: deps.checkoutLeases,
      collaborators: deps.collaborators,
      logger: deps.logger,
      metrics: deps.metrics,
      mainSyncSettings: deps.mainSyncSettings,
      defaultPermissionMode: deps.defaultPermissionMode,
      persist: deps.persist,
      emitSystem: deps.emitSystem,
      setStatus: deps.setStatus,
      secretHold: deps.secretHold,
      createMirror: (parsed, actor) => this.mirrorUC.create(parsed, actor),
      resolveWorkplace: (sessionId, spec, ctx) =>
        this.workplaceUC.resolveWorkplace(sessionId, spec, ctx),
      gateWorkspace: (session, baseSha, startSpec, actor) =>
        this.workplaceUC.gateWorkspace(session, baseSha, startSpec, actor),
      emitPrompt: deps.emitPrompt,
      emitEvents: deps.emitEvents,
      withAttachments: deps.withAttachments,
      withAccessHint: deps.withAccessHint,
      rules: deps.rules,
      emitMainSyncBaseEvent: deps.emitMainSyncBaseEvent,
      makeContext: deps.makeContext,
      createId: deps.createId,
      engineHold: deps.engineHold,
      lead: deps.lead,
    });
    this.archiveUC = new SessionArchive({
      // Plan Schritt 9: der Harness vergisst seine eigene Gesprächskopie — nur für dieses Gespräch.
      vergisstGespraech: async (adapterId, kenner) => {
        const eintrag = deps.registry.get(adapterId);
        const vergiss = eintrag?.adapter.forgetConversation;
        return vergiss ? vergiss.call(eintrag!.adapter, kenner) : false;
      },
      live: deps.live,
      store: deps.store,
      worktrees: deps.worktrees,
      workspaceServices: deps.workspaceServices,
      checkoutLeases: deps.checkoutLeases,
      collaborators: deps.collaborators,
      logger: deps.logger,
      metrics: deps.metrics,
      repo: deps.repo,
      queue: deps.queue,
      uncertainQueue: deps.uncertainQueue,
      inFlightInputs: deps.inFlightInputs,
      recovery: deps.recovery,
      interruption: deps.interruption,
      get: deps.get,
      require: deps.require,
      persist: deps.persist,
      emitSystem: deps.emitSystem,
      appendCold: deps.appendCold,
      setStatus: deps.setStatus,
      openStopped: deps.openStopped,
      chainWork: deps.chainWork,
      stop: deps.stop,
      teardownWorkspaceOnce: (sessionId, actor) =>
        this.workplaceUC.teardownWorkspaceOnce(sessionId, actor),
      tidyWorktree: (sessionId) => this.workplaceUC.tidyWorktree(sessionId),
      pathExists: deps.pathExists,
      purgeSessionFiles: deps.purgeSessionFiles,
      terminateSessionProcesses: deps.terminateSessionProcesses,
      purgeSessionArtifacts: deps.purgeSessionArtifacts,
      revokeToken: deps.revokeToken,
    });
  }
}
