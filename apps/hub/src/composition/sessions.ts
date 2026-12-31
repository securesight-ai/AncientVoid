import { publicSessions } from "./sessions-api.ts";
/** EPIC-P101 T101.19–22 — Composition für sessions (ADR-0146 §3.8): Ports → API. */
import type { AttachmentApi } from "../features/attachments/application/api.ts";
import { createSessionCollaborators } from "./session-collaborators.ts";
import { wireObservability } from "./observability.ts";
import { wireArtifacts } from "./artifacts.ts";
import { sessionsAccess } from "./access.ts";
import type { ApprovalsApi, OperationsApi } from "../features/approvals/application/api.ts";
import type {
  HubNotification,
  MainSyncSettings,
  ReportingSink,
} from "@ancientvoid/contracts";
import type { HubDatabase } from "./db.ts";
import { redactEvent } from "../features/sessions/infrastructure/eventstore.ts";
import { sessionIoPorts } from "./session-io-ports.ts";
import { wireSecondOpinion } from "./second-opinion.ts";
import { createSessionsService } from "./sessions-service.ts";
import { INTERNAL_LEAD_MOVE, type SessionsApi } from "../features/sessions/application/api.ts";
import type { SessionsObservability, SessionsOptions } from "../features/sessions/application/sessions-options.ts";
import type { ToolGate } from "../features/sessions/application/tool-permissions.ts";
import { createSessionQueue } from "../features/sessions/infrastructure/sqlite-session-queue.ts";
import { type WorktreeManager } from "../features/workspace/index.ts";
import { relativeDataDir } from "../features/search/index.ts";
import type { Pforte } from "../features/inference/index.ts";
import { createSessionsFeature, type SessionsFeature } from "../features/sessions/index.ts";
import { SqliteSessionRepository } from "../features/sessions/infrastructure/sqlite-session-repository.ts";
import { createSqliteNotifications } from "../features/sessions/infrastructure/sqlite-notification-repository.ts";
import type { PlannerModelConfig } from "../features/commands/application/model.ts";
import type { TokenServiceApi } from "../features/identity/application/api.ts";
import type { AdapterPort, EventLog, TokenWiderruf, WorkerPort } from "../features/sessions/application/ports.ts";
import {
  sessionAuthFrom,
  type SessionAuth,
} from "../shared/session/index.ts";
import { workspaceProjects } from "./workspace.ts";

export interface WireSessionsInput {
  /** Das geteilte Operations-Protokoll (EPIC-P106 T106.46, Weg B1). */
  operations: OperationsApi;
  db: HubDatabase;
  /** T106.63: EventStore erfüllt EventLog strukturell (Klasse bis T106.65 in core/platform). */
  events: EventLog;
  adapters: AdapterPort;
  workers: WorkerPort;
  workplace: WorktreeManager;
  approvals: ApprovalsApi;
  requireStepApprovals: boolean;
  dailyCapUsd: number | null;
  reportingSinks: ReportingSink[];
  observability: SessionsObservability;
  mirrorDataDir: string;
  defaultPermissionMode: string | null;
  mainSyncSettings: (projectPath: string) => MainSyncSettings;
  pforte: Pforte | null; engineHold?: SessionsOptions["engineHold"]; // ADR-0199
  sessionRules: NonNullable<SessionsOptions["sessionRules"]>;
  chatPlace?: SessionsOptions["chatPlace"]; chatFace?: SessionsOptions["chatFace"]; // Die Chat-Fassade: Gespräche starten in Alltagssprache, nicht mit dem Werkstatt-Block.
  /** EPIC-P130: globaler und projektindividueller Learning-Loop-Zugang. */
  learningLoop?: SessionsOptions["learningLoop"];
  toolPermissions: ToolGate;
  aiTitles: PlannerModelConfig | null; chatProject?: string | null;
  notifier: (n: HubNotification) => unknown;
  /** `importRoots` (BUG-0443): Ordner außerhalb des Arbeitsordners, aus denen ein Ergebnis als Anhang gesichert werden darf. */
  artifactStorage?: { dataDir: string; attachments: AttachmentApi; importRoots?: readonly string[] };
  /** BUG-0384: Bridge-Token einer gelöschten Session widerrufen. */
  tokens?: TokenWiderruf;
  accessFile?: NonNullable<SessionsOptions["access"]>["file"]; accessProposals?: NonNullable<SessionsOptions["access"]>["proposals"];
}

export interface WiredSessions {
  api: SessionsApi;
  feature: SessionsFeature;
  /** Das Operations-Protokoll der Hub-Laufzeit (aus wireApprovals, T106.46) — sessions hält keins selbst. */
  operations: OperationsApi;
}

/**
 * Bindet Sessions-Ports und abonniert approvals.onDecision → applyApprovedSteer.
 * Keine enable*-Nachinjektion auf dem Production-Pfad.
 */
export function wireSessions(input: WireSessionsInput): WiredSessions {
  const artifactStorage = input.artifactStorage;
  const artifactApi = wireArtifacts();
  const artifacts: SessionsOptions["artifacts"] = artifactStorage && {
    collect: (request) => {
      const excluded = relativeDataDir(request.root, artifactStorage.dataDir);
      return artifactApi.collect({ ...request, excludeDirs: excluded === undefined ? [] : [excluded] });
    },
    snapshot: (request) => artifactApi.snapshot({ attachments: artifactStorage.attachments, ...request }),
    purgeSession: (sessionId) => artifactStorage.attachments.deleteSession(sessionId),
  };
  const access = input.accessFile && sessionsAccess(input.accessFile, input.accessProposals);
  // EPIC-P106 T106.4 (B1) + T106.46: das Operations-Protokoll entsteht genau einmal pro Hub, in wireApprovals.
  // sessions, knowledge und scan bekommen dieselbe Instanz (ihr Gedächtnis trägt die
  // Einmal-Garantie einer freigegebenen Operation, T74.6/ADR-0019).
  const operations = input.operations;
  const api = publicSessions(createSessionsService({
    db: input.db,
    events: input.events,
    adapters: input.adapters,
    workers: input.workers,
    // T106.63: Repository + EventStore/Worker/Adapter kommen als Häfen; Infra nur hier.
    repo: new SqliteSessionRepository(input.db), notifications: createSqliteNotifications(input.db),
    queue: createSessionQueue(input.db),
    redactEvent,
    collaborators: createSessionCollaborators({ db: input.db, events: input.events, operations }),
    workplace: input.workplace,
    approvals: input.requireStepApprovals ? input.approvals : null,
    dailyCapUsd: input.dailyCapUsd,
    reportingSinks: input.reportingSinks,
    sessionSummary: wireObservability().buildSessionSummary,
    observability: input.observability,
    mirrorDataDir: input.mirrorDataDir,
    defaultPermissionMode: input.defaultPermissionMode,
    mainSyncSettings: input.mainSyncSettings,
    pforte: input.pforte, engineHold: input.engineHold,
    sessionRules: input.sessionRules,
    ...(input.chatFace ? { chatFace: input.chatFace } : {}), ...(input.chatPlace ? { chatPlace: input.chatPlace } : {}), ...(input.learningLoop ? { learningLoop: input.learningLoop } : {}),
    workspaceApprovals: input.approvals,
    toolPermissions: input.toolPermissions,
    aiTitles: input.aiTitles, chatProject: input.chatProject ?? null,
    notifier: input.notifier,
    artifacts, artifactImportRoots: artifactStorage?.importRoots ?? [],
    tokens: input.tokens,
    access, leadMove: INTERNAL_LEAD_MOVE, // EPIC-P117 T117.14: der fünf stufige Führungswechsel (ADR-0155 §4)
    ...sessionIoPorts(input.events.directory(), artifactStorage?.dataDir),
    // EPIC-P117 T117.9: Häfen der Zweitmeinung, Schlüssel der Freigabe je Hub-Lauf; die Ziel-Verzeichnisse (T117.10) unter der Ablage.
    secondOpinion: wireSecondOpinion(input.events.directory(), (msg, fields) => (input.observability.logger ?? console).warn(msg, fields)),
  }));
  // onDecision → applyApprovedSteer verdrahtet createHubApp (auch Tests ohne wireSessions).
  return { api, feature: bindSessionsFeature(api), operations };
}

/**
 * EPIC-P106 T106.41: Sessions-HTTP mit gebundener workspace-Pfadprüfung.
 * Tests/Messläufe, die bisher `createSessionsFeature({ api })` riefen.
 */
export function bindSessionsFeature(api: SessionsApi): SessionsFeature {
  const projects = workspaceProjects();
  return createSessionsFeature({
    api,
    isProjectPathAllowed: projects.isProjectPathAllowed,
    ensureProjectDir: projects.ensureProjectDir,
  });
}

/** T101.21: Auth-Port (E2) aus TokenService. */
export function wireSessionAuth(tokens: TokenServiceApi): SessionAuth {
  return sessionAuthFrom(tokens);
}
