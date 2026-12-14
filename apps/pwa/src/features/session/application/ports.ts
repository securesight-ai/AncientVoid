import type { FilterPreset } from "../domain/event-filter.ts";
import type {
  Ack,
  CreateReviewNoteBody,
  DiffHunk,
  HubApi,
  MainSyncApplyDto,
  MainSyncCheckDto,
  PcState,
  QueuePatch,
  QueuedPrompt,
  ReviewNoteStatus,
  ReviewNoteView,
  RunEstimate,
  SessionDiffResult,
  SessionDraft,
  SessionRecord,
  SessionTokenTotals,
  SteerInput,
  WorkplaceStatus,
} from "../../../shared/api.ts";
import type { LoopSpec } from "@ancientvoid/contracts";
import type { NormalizedEvent } from "../../../shared/ws.ts";

/** Port: Session-HTTP (presentation/application nutzen ihn, nicht infrastructure/). */
export interface SessionClient {
  sessions(): Promise<SessionRecord[]>;
  session(id: string): Promise<SessionRecord>;
  createSession(body: {
    adapter?: string;
    project: string;
    loop?: LoopSpec;
    prompt?: string;
    model?: string;
    budgetUsd?: number | null;
    args?: { skill?: string; agent?: string; permissionMode?: string };
    workspaceMode?: "worktree" | "direct";
    confirmDirty?: boolean;
    confirmSharedFolder?: boolean;
    adoptNativeSessionId?: string;
    adoptFork?: boolean;
    title?: string;
    mirrorNativeSessionId?: string;
    attachmentIds?: string[];
  }): Promise<SessionRecord>;
  steer(id: string, input: SteerInput, inputId?: string, takeover?: boolean, queue?: boolean): Promise<Ack>;
  setSessionMeta(
    id: string,
    meta: { title?: string | null; pinned?: boolean; autoResumeOnLimit?: boolean },
  ): Promise<SessionRecord>;
  setArchived(id: string, archived: boolean): Promise<SessionRecord>;
  deleteSession(id: string): Promise<void>;
  mainSyncCheck(sessionId: string): Promise<MainSyncCheckDto>;
  mainSyncApply(
    sessionId: string,
    opts?: { conflictStrategy?: "abort" | "favor-session" },
  ): Promise<MainSyncApplyDto>;
  sessionDiff(id: string): Promise<SessionDiffResult>;
  sessionReviews(id: string): Promise<{ items: ReviewNoteView[]; journalSkippedLines: number }>;
  createReviewNote(id: string, body: CreateReviewNoteBody): Promise<{ note: ReviewNoteView }>;
  updateReviewNote(id: string, noteId: string, text: string): Promise<{ note: ReviewNoteView }>;
  deleteReviewNote(id: string, noteId: string): Promise<{ ok: boolean }>;
  setReviewNoteStatus(
    id: string,
    noteId: string,
    status: ReviewNoteStatus,
  ): Promise<{ note: ReviewNoteView }>;
  previewReviewFeedback(
    id: string,
    noteIds: string[],
  ): Promise<{ prompt: string; needsAttachment: boolean }>;
  sendReviewFeedback(
    id: string,
    body: { noteIds: string[]; targetSessionId?: string; operationId: string },
  ): Promise<{ ok: boolean; detail?: string; prompt?: string }>;
  requestBudgetTopUp(
    id: string,
    budgetUsd: number,
    reason?: string,
  ): Promise<{ ok: boolean; detail?: string }>;
  sessionDiffHunk(
    id: string,
    path: string,
    commit?: string,
  ): Promise<{ path: string; hunks: DiffHunk[] }>;
  events(
    id: string,
    afterSeq?: number,
    limit?: number,
  ): Promise<
    { seq: number; type: string; summary: string; ts: string; payload: unknown; blobRef: string | null }[]
  >;
  sessionTokens(id: string): Promise<SessionTokenTotals>;
  eventBlob(sessionId: string, blobRef: string): Promise<string>;
  workplace(id: string): Promise<WorkplaceStatus>;
  applyToProject(
    id: string,
  ): Promise<{ ok: boolean; into?: string; commit?: string; files?: number; detail?: string }>;
  resumeSession(id: string): Promise<{ ok: boolean; detail?: string }>;
  repairSession(id: string): Promise<{ ok: boolean; detail?: string }>;
  saveSessionArtifact(
    sessionId: string,
    path: string,
  ): Promise<{ ok: boolean; attachmentId?: string; approvalId?: string; detail?: string }>;
  stopSession(id: string): Promise<{ ok: boolean }>;
  suggestFocus(id: string): Promise<SessionRecord>;
  draft(id: string): Promise<SessionDraft>;
  saveDraft(
    id: string,
    text: string,
    attachmentIds: string[],
    baseRevision: number,
  ): Promise<{ ok: true; draft: SessionDraft } | { ok: false; current: SessionDraft }>;
  sessionPc(id: string): Promise<PcState>;
  handoverDraft(
    id: string,
  ): Promise<{
    prompt: string;
    adapter: string;
    model: string | null;
    reason: { category: string; title: string; detail: string } | null;
  }>;
  handover(
    id: string,
    body: { adapter: string; model?: string; prompt: string },
  ): Promise<SessionRecord>;
  runEstimate(id: string): Promise<RunEstimate>;
  sessionQueue(id: string): Promise<QueuedPrompt[]>;
  removeQueued(id: string, queueId: string): Promise<{ ok: boolean }>;
  sendQueuedNow(id: string, queueId: string): Promise<Ack>;
  editQueued(id: string, queueId: string, patch: QueuePatch): Promise<Ack>;
}

/** Port: Offline-Tail-Cache (localStorage) — Implementierung in infrastructure/. */
export interface TailCache {
  load(hostKey: string, id: string): CachedTail | null;
  save(hostKey: string, id: string, events: NormalizedEvent[]): void;
}

interface CachedTail {
  at: string;
  events: NormalizedEvent[];
}

/** HubApi plus session-exklusive HTTP (T101.25). */
export type SessionAwareApi = HubApi & SessionClient;

;

/** Lokale Kopie eines Entwurfs (dieses Gerät, auch offline). */
export interface LocalDraft {
  text: string;
  attachmentIds: string[];
  /** Hub revision this text is based on. */
  revision: number;
  /** Typed here, not yet on the hub. */
  dirty: boolean;
}

/** Port: Gerätezustand der Session-Fläche (K7: nie Session-Wahrheit) — Implementierung in infrastructure/. */
export interface SessionDeviceStore {
  tailCache: TailCache;
  readDraft: (key: string) => LocalDraft | null;
  writeDraft: (key: string, draft: LocalDraft) => void;
  removeDraft: (key: string) => void;
  loadFilter: () => FilterPreset;
  saveFilter: (filter: FilterPreset) => void;
  readTailScroll: (sessionId: string, tab: string) => number | null;
  writeTailScroll: (sessionId: string, tab: string, top: number) => void;
  loadQueueDelivery: () => "queue" | "now";
  saveQueueDelivery: (mode: "queue" | "now") => void;
  /** null = nie gewählt. */
  loadControlsHidden: () => boolean | null;
  saveControlsHidden: (hidden: boolean) => void;
  /** Wirft bei kaputtem Eintrag — der Aufrufer räumt ihn dann weg. */
  readSourceView: () => { hash?: string; view?: string } | null;
  clearSourceView: () => void;
  readReviewOutbox: (sessionId: string) => ReviewOutboxEntry[];
  writeReviewOutbox: (sessionId: string, entries: ReviewOutboxEntry[]) => void;
  preselectProject: (path: string) => void;
  preselectPrompt: (prompt: string) => void;
  /** Auf-/zugeklappte Züge des Chats (sessionStorage). */
  readTurnFolds: (sessionId: string) => Record<string, boolean>;
  writeTurnFolds: (sessionId: string, folds: Record<string, boolean>) => void;
  readPendingCodeSearch: () => { sessionId?: string } | null;
  readStatusNote: (sessionId: string) => string;
  writeStatusNote: (sessionId: string, text: string) => void;
  /** Wurde die Notiz dieser Session zum Öffnen angefragt? Verbraucht die Anfrage. */
  takeOpenStatusNote: (sessionId: string) => boolean;
}

/** AC-P36-5: offline geparkte Review-Mutation. */
export interface ReviewOutboxEntry {
  id: string;
  kind: "create" | "update" | "delete" | "status";
  noteId?: string;
  body?: { basis: { baseRef: string; scope: { kind: "commit"; sha: string } | { kind: "uncommitted" } }; anchor: ReviewNoteView["anchor"]; text: string };
  text?: string;
  status?: ReviewNoteStatus;
  queuedAt: string;
}

/** Ein Quellen-Chip für den Composer (Form wie in `app/sources.ts`). */
export interface SourceRef {
  id: string;
  kind: "code" | "review" | "test" | "forge";
  label: string;
  excerpt: string | null;
  hash: string | null;
  view?: "forge";
}

type FieldId = "reply" | "new_prompt" | "session_title" | "code_query" | "session_filter";

export interface SessionShellKit {
  addSource: (target: string, ref: SourceRef) => SourceRef[];
  sourcesOf: (target: string) => SourceRef[];
  sourcesBlock: (sources: SourceRef[]) => string;
  consumeSources: (target: string, submitted: SourceRef[]) => void;
  subscribeSourceJump: (fn: () => void) => () => void;
  getHere: () => { sessionId: string | null; sessionRevision: number | null };
  setHere: (next: { page?: "session" | "dashboard"; hostId?: string | null; sessionId?: string | null; sessionRevision?: number | null }) => void;
  registerField: (id: FieldId, handle: { get: () => string; set: (text: string) => void }) => () => void;
  touchField: (id: FieldId) => void;
  registerShortcut: (id: string, handler: (event: KeyboardEvent) => void) => () => void;
  openLayer: (kind: "files" | "browser" | "devices") => void;
  copyIntoShelf: (text: string, origin: "eintrag" | "befehl" | "kennung" | "text" | "diktat" | "markierung" | "andere-app") => Promise<boolean>;
}
