import type {
  Ack,
  MainSyncApplyResult,
  MainSyncCheckResult,
  SessionRecord,
  WorkspaceStatus,
} from "@ancientvoid/contracts";
import type { QueuedPrompt } from "../domain/session-queue.ts";
import type { SessionWorkspaceGroup } from "./session-workspace-group.ts";
import type { SessionRuntime } from "./session-runtime.ts";

export type SessionsService = SessionRuntime & SessionsFacade;

export interface SessionsFacade {
  resume(sessionId: string, actor?: string): Promise<Ack>;
  repair(sessionId: string, actor?: string): Promise<Ack>;
  park(sessionId: string, actor?: string): Promise<Ack>;
  delete(sessionId: string, actor?: string): Promise<Ack>;
  archive(sessionId: string, archived: boolean, actor?: string): Promise<SessionRecord>;
  setArchived(sessionId: string, archived: boolean): SessionRecord;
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
  mainSyncCandidates(): ReturnType<SessionWorkspaceGroup["mainSyncUC"]["candidates"]>;
  workspaceService(sessionId: string, serviceId: string): ReturnType<SessionWorkspaceGroup["workplaceUC"]["workspaceService"]>;
  workspaceServiceLogs(sessionId: string, serviceId: string): ReturnType<SessionWorkspaceGroup["workplaceUC"]["workspaceServiceLogs"]>;
  workspaceStatus(sessionId: string): Promise<WorkspaceStatus | null>;
  workplacePreview(project: string): ReturnType<SessionWorkspaceGroup["workplaceUC"]["workplacePreview"]>;
  workplaceStatus(sessionId: string): ReturnType<SessionWorkspaceGroup["workplaceUC"]["workplaceStatus"]>;
  retryWorkspaceSetup(sessionId: string, actor?: string): Promise<Ack>;
  applyToProject(sessionId: string, actor?: string): ReturnType<SessionWorkspaceGroup["workplaceUC"]["applyToProject"]>;
  refreshMirror(sessionId: string): Promise<void>;
  suggestFocus(sessionId: string, actor?: string): Promise<SessionRecord>;
  recoverAll(): Promise<{ recovered: number; failed: number; reaped: string[]; uncontrolled: number }>;
  shutdown(options?: { keepWorkers?: boolean }): Promise<void>;
  runHeartbeat(): Promise<void>;
}
