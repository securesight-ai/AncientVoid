import type { BridgeEntry, BridgeOutcome, IssueView } from "../domain/types.ts";

/** Nur der Sessions-Ausschnitt, den die Bridge braucht — Fake-freundlich testbar. */
export interface BridgeSessions {
  create(spec: { adapter: string; project: string; prompt: string; workspaceMode: "worktree"; model?: string }, actor: string): Promise<{ id: string }>;
  get(id: string): { status: string; lastSeq: number } | undefined;
  tail(id: string, fromSeq: number, limit: number): Promise<Array<{ type: string; payload: Record<string, unknown> }>>;
}

export interface BridgeClient {
  listLabeledIssues(label: string, sinceIso: string): Promise<IssueView[]>;
  createComment(issueNumber: number, body: string): Promise<string>;
}

/** Journal-Kante der Bridge (K7: Zustand aus Snapshot + Journal) — die Datei-
 * Umsetzung liegt in infrastructure/issue-journal.ts, gebunden wird sie in composition. */
export interface IssuesJournal {
  readonly throughUtc: string | null;
  entry(issue: number): BridgeEntry | undefined;
  dispatched(): BridgeEntry[];
  recent(): BridgeEntry[];
  errors(): Array<{ at: string; detail: string }>;
  recordPoll(throughUtc: string, at: string): void;
  recordDispatched(issue: number, title: string, url: string, sessionId: string, at: string): void;
  recordSettled(issue: number, outcome: BridgeOutcome, at: string): void;
  recordError(detail: string, at: string): void;
}

export interface IssueBridgeDeps {
  client: BridgeClient;
  journal: IssuesJournal;
  sessions: BridgeSessions;
  log?: (line: string) => void;
  now?: () => Date;
}
