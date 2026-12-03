/**
 * EPIC-P101 T101.19 — Composition-Bindung für sessions (ADR-0146 §3.8).
 * Hier und nur hier: Ports → SessionManager; Freigabe-Rückweg per onDecision.
 */
import type {
  HubNotification,
  MainSyncSettings,
  ReportingSink,
  WorkerRunner,
} from "@ancientvoid/contracts";
import {
  SessionManager,
  type AdapterRegistry,
  type ApprovalService,
  type EventStore,
  type HubDatabase,
  type Pforte,
  type PlannerModelConfig,
  type SessionManagerObservability,
  type ToolGate,
  type WorktreeManager,
} from "@ancientvoid/core";

export interface WireSessionsInput {
  db: HubDatabase;
  events: EventStore;
  adapters: AdapterRegistry;
  workers: WorkerRunner;
  workplace: WorktreeManager;
  approvals: ApprovalService;
  requireStepApprovals: boolean;
  dailyCapUsd: number | null;
  reportingSinks: ReportingSink[];
  observability: SessionManagerObservability;
  mirrorDataDir: string;
  defaultPermissionMode: string | null;
  mainSyncSettings: (projectPath: string) => MainSyncSettings;
  pforte: Pforte | null;
  toolPermissions: ToolGate;
  aiTitles: PlannerModelConfig | null;
  notifier: (n: HubNotification) => unknown;
}

/**
 * Bindet Sessions-Ports und abonniert approvals.onDecision → applyApprovedSteer.
 * Keine enable*-Nachinjektion auf dem Production-Pfad.
 */
export function wireSessions(input: WireSessionsInput): SessionManager {
  const sessions = new SessionManager({
    db: input.db,
    events: input.events,
    adapters: input.adapters,
    workers: input.workers,
    workplace: input.workplace,
    approvals: input.requireStepApprovals ? input.approvals : null,
    dailyCapUsd: input.dailyCapUsd,
    reportingSinks: input.reportingSinks,
    observability: input.observability,
    mirrorDataDir: input.mirrorDataDir,
    defaultPermissionMode: input.defaultPermissionMode,
    mainSyncSettings: input.mainSyncSettings,
    pforte: input.pforte,
    workspaceApprovals: input.approvals,
    toolPermissions: input.toolPermissions,
    aiTitles: input.aiTitles,
    notifier: input.notifier,
  });

  input.approvals.onDecision(async (request, decidedByLabel) => {
    if (request.status !== "approved" || request.action !== "steer.prompt") return;
    await sessions.applyApprovedSteer(request.id, decidedByLabel);
  });

  return sessions;
}
