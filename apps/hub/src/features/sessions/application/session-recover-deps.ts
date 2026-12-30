/**
 * EPIC-P112 T112.52 — Deps für SessionRecover / recoverOne (kein Zyklus recover↔recover-one).
 */
import type {
  HubLogger,
  HubMetrics,
  SessionRecord,
  AdapterContext,
  SessionStatus,
  NormalizedEvent,
} from "@ancientvoid/contracts";
import type {
  AdapterPort,
  EventLog,
  WorkerPort,
  SessionCollaborators,
} from "./ports.ts";
import type { SessionQueue } from "../domain/session-queue.ts";
import type { LiveSession } from "../domain/session-state.ts";
import type { SessionInterruption } from "./session-interruption.ts";
import type { SessionRecovery } from "./session-recovery.ts";
import type { ApprovalFlow } from "./approval-flow.ts";
import type {
  Workplace,
  WorkspaceDienste,
  WorkspaceLaufzeit,
} from "./workspace-ports.ts";

export interface SessionRecoverDeps {
  live: Map<string, LiveSession>;
  /** ADR-0193: stellt einen laufenden Review-Timer aus dem Journal wieder her. */
  reviewTimer?: { recover(session: LiveSession, events: readonly NormalizedEvent[]): void };
  queue: SessionQueue;
  uncertainQueue: Set<string>;
  store: EventLog;
  registry: AdapterPort;
  worktrees: Workplace | undefined;
  workspaceServices: WorkspaceDienste;
  collaborators: SessionCollaborators;
  workspaces: WorkspaceLaufzeit;
  interruption: SessionInterruption;
  recovery: SessionRecovery;
  autoResumeInterrupted: boolean;
  metrics: HubMetrics | undefined;
  logger: HubLogger;
  recoveryBudgetMs: number;
  /** BUG-0487: längste Wartezeit des Starts auf die Sessions; was dann noch läuft, wird nachgereicht. */
  recoveryWaitMs: number;
  runner: WorkerPort;
  flow: ApprovalFlow;
  makeContext: (session: LiveSession) => AdapterContext;
  setStatus: (session: LiveSession, status: SessionStatus) => Promise<void>;
  emitSystem: (
    session: LiveSession,
    kind: string,
    payload: Record<string, unknown>,
  ) => Promise<void>;
  list: () => SessionRecord[];
  /** EPIC-P117 T117.11 (K7): Ausgleich der Aufträge der Zweitmeinung nach einem Neustart — einmal, nach den Sessions. */
  secondOpinionAusgleich?(): Promise<void>;
  hasSeenInput: (sessionId: string, inputId: string) => boolean;
  dropOrphanedTools: (session: LiveSession) => Promise<void>;
  healWaitingApproval: (
    session: LiveSession,
    afterRestart: boolean,
  ) => Promise<void>;
  endActivity: (
    sessionId: string,
    id: string,
    code?: number,
  ) => Promise<boolean>;
  scheduleDrain: (sessionId: string) => void;
  persist: (record: SessionRecord) => void;
  /** EPIC-P117 T117.14: der Ausgleichsschritt für unterbrochene Führungswechsel (ADR-0155, Crashfälle) — nach dem Aufräumen verwaister Worker. */
  leadRecover: (records: readonly SessionRecord[]) => Promise<void>;
}
