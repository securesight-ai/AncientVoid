/**
 * EPIC-P101 T101.19 — Options-Objekt statt Positionsparameter (ADR-0146 §3.8).
 */
import type {
  AccessState,
  HubLogger,
  HubMetrics,
  HubNotification,
  MainSyncSettings,
  NormalizedEvent,
  ReportingSink,
  SessionRecord,
  SessionSummary,
} from "@ancientvoid/contracts";
import type { HubDatabase } from "../../platform/index.ts";
import type { ToolGate } from "./tool-permissions.ts";
import type { AdapterPort, ArtifactSammler, Clock, EventLog, InferenzPforte, Notifier, SessionCollaborators, SessionRepository, TitleModelConfig, WorkerPort } from "./application/ports.ts";
import type { ApprovalGate, Workplace } from "./application/workspace-ports.ts";

export interface SessionManagerObservability {
  autoResumeInterrupted?: boolean;
  automaticCompaction?: () => boolean;
  logger?: HubLogger;
  metrics?: HubMetrics;
  /** K7 budget for recoverAll in ms (default 3000); tests lower it. */
  recoveryBudgetMs?: number;
  /** T17.4: hard cap for the hub's wait on one adapter submission in ms
   * (default 30_000, see DEFAULT_STEER_WAIT_MS); tests lower it. There is
   * deliberately no "0 = off" — no unbounded waits in the server. */
  steerWaitMs?: number;
}

/**
 * Ein Parameter für SessionManager — Ports + Konfiguration.
 * Frühere Nachinjektion (enableToolPermissions / enableWorkspaceApprovals /
 * enableAiTitles / onNotification) gehört hierher; Composition bindet sie.
 */
export interface SessionManagerOptions {
  db: HubDatabase;
  events: EventLog;
  adapters: AdapterPort;
  workers: WorkerPort;
  /** T106.63: Pflicht in Production/Tests — SqliteSessionRepository aus features/.../infrastructure. */
  repo?: SessionRepository | undefined;
  clock?: Clock | undefined;
  heartbeatIntervalMs?: number | undefined;
  workplace?: Workplace | null | undefined;
  /** Gate für steer.prompt wenn requireStepApprovals. */
  approvals?: ApprovalGate | null | undefined;
  dailyCapUsd?: number | null | undefined;
  reportingSinks?: ReportingSink[] | undefined;
  /**
   * T101.27: Session-Digest liegt in observability — Injection vermeidet
   * den Zyklus sessions ↔ observability (health liest sessions).
   */
  sessionSummary?: ((record: SessionRecord, events: NormalizedEvent[]) => SessionSummary) | undefined;
  observability?: SessionManagerObservability | undefined;
  mirrorDataDir?: string | undefined;
  defaultPermissionMode?: string | null | undefined;
  mainSyncSettings?: ((projectPath: string) => MainSyncSettings) | null | undefined;
  pforte?: InferenzPforte | null | undefined;
  /** Ehemals enableToolPermissions. */
  toolPermissions?: ToolGate | null | undefined;
  /** Ehemals enableWorkspaceApprovals. */
  workspaceApprovals?: ApprovalGate | null | undefined;
  /** Ehemals enableAiTitles. */
  aiTitles?: TitleModelConfig | null | undefined;
  /** Ehemals onNotification — erster Listener. */
  notifier?: Notifier | ((n: HubNotification) => unknown) | null | undefined;
  artifacts?: ArtifactSammler | null | undefined;
  /** EPIC-P106 T106.4: was sessions von anderen core-Modulen braucht (gebunden in der Composition). */
  collaborators: SessionCollaborators;
  access?: { file: { state(): AccessState }; command?: string } | null | undefined;
}
