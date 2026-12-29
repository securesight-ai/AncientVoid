import type {
  Ack, CheckpointReport, PlanProgress, PlanReport, PlanTick, ProgressFileProjects, SessionRulesView,
  MainSyncApplyResult,
  MainSyncCheckResult,
  SessionRecord,
  WorkspaceStatus,
} from "@ancientvoid/contracts";
import type { QueuedPrompt } from "../domain/session-queue.ts";
import type { MainSyncKandidat } from "./workspace-ports.ts";
import type { SessionPlanView } from "./session-plans.ts";
import type { SessionRuntime } from "./session-runtime.ts";

export type SessionsService = SessionRuntime & SessionsFacade;

export interface SessionsFacade {
  sessionRulesView(): SessionRulesView | null;
  setProgressProjects(projects: ProgressFileProjects): void;
  /** ADR-0174: Arbeitsplan und jüngster Checkpoint; auch für beendete Sessions. */
  planView(sessionId: string): Promise<SessionPlanView>;
  /** ADR-0181: der Stand für die Liste der Sitzungen, sofort aus dem Speicher. */
  planProgress(sessionId: string): PlanProgress | null;
  reportPlan(sessionId: string, report: PlanReport | PlanTick): Promise<Ack>;
  reportCheckpoint(sessionId: string, report: CheckpointReport): Promise<Ack>;
  resume(sessionId: string, actor?: string, releaseWriter?: boolean): Promise<Ack>;
  repair(sessionId: string, actor?: string): Promise<Ack>;
  park(sessionId: string, actor?: string): Promise<Ack>;
  delete(sessionId: string, actor?: string): Promise<Ack>;
  archive(sessionId: string, archived: boolean, actor?: string): Promise<SessionRecord>;
  setArchived(sessionId: string, archived: boolean): SessionRecord;
  /** ADR-0162: „erledigt“ setzen und aufheben; ein Agentenversuch kommt ins Journal. */
  setDone(sessionId: string, done: boolean, actor?: string): Promise<SessionRecord>;
  noteDoneAttempt(sessionId: string, actor: string): Promise<void>;
  setMeta(sessionId: string, meta: { title?: string | null; pinned?: boolean }): Promise<SessionRecord>;
  setAutoResumeOnLimit(sessionId: string, on: boolean, actor?: string): Promise<SessionRecord>;
  queued(sessionId: string): QueuedPrompt[];
  sendQueuedNow(sessionId: string, queueId: string, actor?: string): Promise<Ack>;
  unqueue(sessionId: string, queueId: string, actor?: string): Promise<boolean>;
  editQueued(
    sessionId: string, queueId: string,
    patch: { text?: string | undefined; move?: "front" | "back" | undefined },
    actor?: string, options?: { allowSecrets?: boolean },
  ): Promise<Ack>;
  mainSyncApply(sessionId: string, opts?: { skipFetch?: boolean; conflictStrategy?: "abort" | "favor-session" }): Promise<MainSyncApplyResult>;
  mainSyncCheck(sessionId: string): Promise<MainSyncCheckResult>;
  mainSyncCandidates(): MainSyncKandidat[];
  workspaceService(sessionId: string, serviceId: string): { serviceId: string; state: string; port: number | null; pid: number | null; } | null;
  workspaceServiceLogs(sessionId: string, serviceId: string): Promise<{ serviceId: string; tail: string; truncated: boolean; updatedAt: string; } | null>;
  workspaceStatus(sessionId: string): Promise<WorkspaceStatus | null>;
  workplacePreview(project: string): Promise<{ checkoutId: string; isGit: boolean; worktreePossible: boolean; branch: string | null; head: string | null; dirty: string[]; dirtyTruncated: boolean; heldBy: string | null; holders: string[]; }>;
  workplaceStatus(sessionId: string): Promise<{ mode: SessionRecord["workspaceMode"]; baseline: SessionRecord["workspaceBaseline"]; path: string; drift: { headMoved: boolean; branchChanged: boolean; head: string | null; branch: string | null; } | null; leaseGeneration: number | null; } | undefined>;
  retryWorkspaceSetup(sessionId: string, actor?: string): Promise<Ack>;
  applyToProject(sessionId: string, actor?: string): Promise<{ ok: true; into: string; commit: string; files: number; } | { ok: false; detail: string; }>;
  refreshMirror(sessionId: string): Promise<void>;
  suggestFocus(sessionId: string, actor?: string): Promise<SessionRecord>;
  recoverAll(): Promise<{ recovered: number; failed: number; reaped: string[]; uncontrolled: number; pending: number }>;
  shutdown(options?: { keepWorkers?: boolean }): Promise<void>;
  runHeartbeat(): Promise<void>;
}
