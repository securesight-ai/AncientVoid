/**
 * EPIC-P101 T101.19 / T101.21 / T101.22 — Composition-Bindung für sessions (ADR-0146 §3.8).
 * Hier und nur hier: Ports → SessionsService; Feature-Presentation; Freigabe-Rückweg;
 * SessionContext/SessionAuth für andere Features (E2 shared/session).
 */
import type {
  HubNotification,
  MainSyncSettings,
  ReportingSink,
  WorkerRunner,
} from "@ancientvoid/contracts";
import {
  SessionsService,
  type AdapterRegistry,
  type ApprovalService,
  type EventStore,
  type HubDatabase,
  type Pforte,
  type PlannerModelConfig,
  type SessionManagerObservability,
  type ToolGate,
  type TokenService,
  type WorktreeManager,
} from "@ancientvoid/core";
import { createSessionsFeature, type SessionsFeature } from "../features/sessions/index.ts";
import {
  sessionAuthFrom,
  sessionContextFrom,
  type SessionAuth,
  type SessionContext,
} from "../shared/session/index.ts";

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

export interface WiredSessions {
  api: SessionsService;
  feature: SessionsFeature;
}

/**
 * Bindet Sessions-Ports und abonniert approvals.onDecision → applyApprovedSteer.
 * Keine enable*-Nachinjektion auf dem Production-Pfad.
 */
export function wireSessions(input: WireSessionsInput): WiredSessions {
  const api = new SessionsService({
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

  // onDecision → applyApprovedSteer verdrahtet createHubApp (auch Tests ohne wireSessions).

  return { api, feature: createSessionsFeature({ api }) };
}

/** T101.21: Read-only Port für code/forge/reviews/files u. a. */
export function wireSessionContext(sessions: SessionsService): SessionContext {
  return sessionContextFrom(sessions);
}

/** T101.21: Auth-Port (E2) aus TokenService. */
export function wireSessionAuth(tokens: TokenService): SessionAuth {
  return sessionAuthFrom(tokens);
}
