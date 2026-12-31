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
import type { ToolGate } from "./tool-permissions.ts";
import type { EngineHold } from "./engine-hold.ts";
import type { SessionQueue } from "../domain/session-queue.ts";
import type { LearningLoopState } from "@ancientvoid/contracts";
import type { SessionRulesOptions } from "./session-rules.ts";
import type { SecondOpinionPorts } from "./second-opinion-ports.ts";
import type { SecondOpinionTimers } from "./second-opinion-life.ts";
import type {
  AdapterContextFactory,
  AdapterPort,
  ArtifactSammler,
  Clock,
  EventLog,
  EventRedactor,
  InferenzPforte,
  Notifier,
  SessionCollaborators,
  SessionInputs,
  NotificationRepository,
  SessionRepository,
  SessionsDb,
  TitleModelConfig,
  TokenWiderruf,
  WorkerPort,
  AccessVorschlaege,
} from "./ports.ts";
import type { UsageSnapshotStore } from "./session-queries.ts";
import type { ApprovalGate, Workplace } from "./workspace-ports.ts";
import type { INTERNAL_LEAD_MOVE, LeadMovePort } from "./handover-lead.ts";
import type { LeadMoveStep } from "./handover-move.ts";

export interface SessionsObservability {
  autoResumeInterrupted?: boolean;
  automaticCompaction?: () => boolean;
  logger?: HubLogger;
  metrics?: HubMetrics;
  /** K7 budget for recoverAll in ms (default 3000); tests lower it. */
  recoveryBudgetMs?: number;
  /** BUG-0487: so long the hub start waits for the sessions at most (default 10_000). What is
   * still recovering then continues in the background; the hub listens, and those sessions stay
   * closed to prompts until their recovery ends. Like steerWaitMs there is no "0 = off". */
  recoveryWaitMs?: number;
  /** T17.4: hard cap for the hub's wait on one adapter submission in ms
   * (default 30_000, see DEFAULT_STEER_WAIT_MS); tests lower it. There is
   * deliberately no "0 = off" — no unbounded waits in the server. */
  steerWaitMs?: number;
  /** EPIC-P117 T117.11 (ADR-0155 §3): Frist eines Auftrags der Zweitmeinung in ms (Standard 10 Minuten; Konfiguration `secondOpinionTimeoutMinutes`). */
  secondOpinionTimeoutMs?: number | undefined;
  /** EPIC-P117 T117.14 (ADR-0155 §4): beobachtet die dauerhaften Schritte eines Führungswechsels, vor und nach jedem. */
  leadMoveSteps?: (step: LeadMoveStep, phase: "before" | "after", move: { requestId: string; from: string; to: string | null }) => Promise<void> | void;
}

/**
 * Ein Parameter für SessionManager — Ports + Konfiguration.
 * Frühere Nachinjektion (enableToolPermissions / enableWorkspaceApprovals /
 * enableAiTitles / onNotification) gehört hierher; Composition bindet sie.
 */
export interface SessionsOptions {
  db: SessionsDb;
  events: EventLog;
  adapters: AdapterPort;
  workers: WorkerPort;
  releaseWriter?: ((id: string, native: string, cwd: string) => Promise<string | null>) | undefined;
  /** T106.63: SqliteSessionRepository aus features/.../infrastructure. */
  repo: SessionRepository;
  /** T112.125: createSqliteNotifications aus features/.../infrastructure. */
  notifications: NotificationRepository;
  /** EPIC-P95 (AC-P95-10): ohne ihn beginnt jeder Hub-Start mit leerer Kontingent-Tabelle. */
  usageSnapshots?: UsageSnapshotStore | undefined;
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
  observability?: SessionsObservability | undefined;
  mirrorDataDir?: string | undefined;
  defaultPermissionMode?: string | null | undefined;
  mainSyncSettings?: ((projectPath: string) => MainSyncSettings) | null | undefined;
  pforte?: InferenzPforte | null | undefined;
  /** ADR-0199: hält Prompts, solange das Modell des Harness startet; ohne Angabe wartet nichts. */
  engineHold?: EngineHold | undefined;
  /** EPIC-P114: ohne Angabe gibt es weder Regeln noch Fortschrittsdatei. */
  sessionRules?: SessionRulesOptions | undefined;
  /** Die Chat-Fassade: Sessions, die als Gespräch für Nicht-Techniker starten, bekommen den Alltags-Block statt des Werkstatt-Blocks. */
  chatFace?: ((record: SessionRecord) => boolean) | undefined;
  /** ADR-0193: was ein Chat-Agent zu dieser Frage über den Standort des Menschen erfährt. */
  chatPlace?: ((sessionId: string) => Promise<string>) | undefined;
  /** EPIC-P130: ohne Angabe gibt es keinen Learning-Loop-Zugang. */
  learningLoop?: ((project: string) => LearningLoopState | null) | undefined;
  /** Ehemals enableToolPermissions. */
  toolPermissions?: ToolGate | null | undefined;
  /** Ehemals enableWorkspaceApprovals. */
  workspaceApprovals?: ApprovalGate | null | undefined;
  /** Ehemals enableAiTitles. */
  aiTitles?: TitleModelConfig | null | undefined;
  /** Der Ordner der Chat-Flaeche: deren Unterhaltungen bekommen ihren kurzen Satz nach einer Pause neu. */
  chatProject?: string | null;
  /** Ehemals onNotification — erster Listener. */
  notifier?: Notifier | ((n: HubNotification) => unknown) | null | undefined;
  artifacts?: ArtifactSammler | null | undefined;
  /**
   * BUG-0443: Ordner, aus denen ein Ergebnis zusätzlich zum Arbeitsordner gesichert werden darf
   * (Bild aus einem anderen Repo, Screenshot aus `~/Bilder`). Leer = aus: dann gilt nur der
   * Arbeitsordner der Session. Freigabe ist Handarbeit in `hub.config.json`, nie aus dem Prompt.
   */
  artifactImportRoots?: readonly string[];
  /** BUG-0384: Bridge-Token einer Session gehören ihrem Lebenszyklus — Löschen widerruft sie. */
  tokens?: TokenWiderruf | undefined;
  /** EPIC-P106 T106.4: was sessions von anderen core-Modulen braucht (gebunden in der Composition). */
  collaborators: SessionCollaborators;
  /** T106.64: Queue aus infrastructure, gebunden in composition. */
  queue: SessionQueue;
  access?: { file: { state(): AccessState }; command?: string; /** EPIC-P124 T124.4: Vorschläge für einen Zugang, wenn die Eingabe-Origin eingerichtet ist. */ proposals?: AccessVorschlaege } | null | undefined;
  /** T106.64: Event-Redaktion (Composition bindet platform.redactEvent). */
  redactEvent?: EventRedactor | undefined;
  /** T106.64: AdapterContext-Fabrik — sonst Default in SessionRuntime. */
  makeContext?: AdapterContextFactory | undefined;
  /** T112.52: Datei-Ports — Composition/Tests injizieren (application-ohne-io). */
  pathExists: (path: string) => boolean;
  createId?: (() => string) | undefined;
  purgeSessionFiles: (sessionId: string) => Promise<void>;
  /** BUG-0385: beendet Prozesse mit Session-Marker im Worktree — Composition bindet @ancientvoid/workers. */
  terminateSessionProcesses: (sessionId: string, worktreePath: string) => Promise<number[]>;
  /** Native Session-ID aus Worker-Log (Fallback wenn Events keine haben). */
  readNativeIdFromWorkerLog: (dataDir: string, sessionId: string) => Promise<string | undefined>;
  /**
   * EPIC-P117 T117.13/T117.14 (ADR-0155 §4): der fünf stufige Führungswechsel. `INTERNAL_LEAD_MOVE` wählt die
   * Umsetzung im Feature (so bindet die Composition sie); ein eigener Port ersetzt sie (Tests); fehlt beides, antwortet der Hub laut 501.
   */
  leadMove?: LeadMovePort | typeof INTERNAL_LEAD_MOVE | null | undefined;
  /** EPIC-P117 T117.4: SHA-256 (Hex) über UTF-8 — der Hash einer Auftrags-ID (ADR-0155 §2). Composition/Tests injizieren. */
  sha256Hex: (content: string) => string;
  /** EPIC-P117 T117.4: die Auftrags-IDs einer Session (`session_inputs`) an dieser Datenbank — Composition/Tests injizieren. */
  sessionInputs: (db: SessionsDb) => SessionInputs;
  /** EPIC-P117 T117.9: Häfen der Zweitmeinung (Signieren, Hashen, Diff-Stand, Zielstart) — Composition bindet sie; ohne sie antworten ihre Routen 501. */
  secondOpinion?: SecondOpinionPorts | undefined;
  /** EPIC-P117 T117.11: Zeitgeber der Frist eines Auftrags — Tests injizieren, sonst die des Knotens. */
  secondOpinionTimers?: SecondOpinionTimers | undefined;
}


