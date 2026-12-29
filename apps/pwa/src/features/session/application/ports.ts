import type { FilterPreset } from "../domain/event-filter.ts";
import type { FileMeta, LeadTarget, LoopSpec, WorkspacePreviewTicket, WorkspaceServiceLogs, WorkspaceStatus } from "@ancientvoid/contracts";
import type {
  Ack,
  AttachmentRecord,
  MainSyncApplyDto,
  MainSyncCheckDto,
  PcState,
  QueuePatch,
  QueuedPrompt,
  RunEstimate,
  SessionDraft,
  SessionRecord,
  SessionTokenTotals,
  ShellRunDto,
  SteerInput,
  WorkplaceStatus,
} from "../domain/session-dto.ts";
import type { SecondOpinionPreviewDto, SecondOpinionProjectionDto, SecondOpinionSendDto, SecondOpinionStand, SecondOpinionWunsch } from "../domain/second-opinion-dto.ts";
import type {
  CreateReviewNoteBody,
  DiffHunk,
  ReviewNoteStatus,
  ReviewNoteView,
  SessionDiffResult,
} from "../domain/diff-dto.ts";
import type {
  AdapterInfo,
  AdapterUsage,
  ApprovalRequest,
  ApprovalStatus,
  EnhanceResult,
  FleetHost,
  ModelOption,
} from "../domain/hub-dto.ts";
import type { NormalizedEvent } from "../../../shared/session/ws.ts";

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
    args?: { skill?: string; agent?: string; permissionMode?: string; effort?: string };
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
  /** EPIC-P126 (ADR-0168): ein Befehl, den ein Mensch getippt hat — läuft im Arbeitsordner der Session, nur ein Mensch. */
  shell(id: string, command: string): Promise<ShellRunDto>;
  /** Beendet einen laufenden Befehl samt Kindprozessen — derselbe Weg wie bei registrierten Aktionen. */
  shellStop(id: string, runId: string): Promise<unknown>;
  setSessionMeta(
    id: string,
    meta: { title?: string | null; pinned?: boolean; autoResumeOnLimit?: boolean },
  ): Promise<SessionRecord>;
  setArchived(id: string, archived: boolean): Promise<SessionRecord>;
  /** ADR-0162: „erledigt“ setzt und hebt nur ein Mensch. */
  setDone(id: string, done: boolean): Promise<SessionRecord>;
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
  resumeSession(id: string, releaseWriter?: boolean): Promise<{ ok: boolean; detail?: string }>;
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
  /** EPIC-P117 T117.12 (ADR-0155 §3): die Zweitmeinung — lesen, vorschauen, senden, abbrechen. Liefert der Service Worker ohne Verbindung die gespeicherte Projektion (K10), trägt `cachedAt` ihre Speicherzeit. */
  secondOpinionLinks(id: string): Promise<{ data: SecondOpinionProjectionDto; cachedAt: string | null }>;
  secondOpinionPreview(id: string, body: SecondOpinionWunsch): Promise<SecondOpinionPreviewDto>;
  secondOpinionSend(id: string, body: SecondOpinionWunsch & { consent: string }): Promise<SecondOpinionSendDto>;
  secondOpinionAbort(id: string, requestId: string): Promise<SecondOpinionSendDto>;
  /** Der beobachtbare Stand der Aufträge einer Quelle — frisch gehalten, solange einer offen ist; offline der letzte Stand (K10). */
  secondOpinionStand(id: string): SecondOpinionStand;
  /** EPIC-P117 T117.15: „Hier weiterarbeiten“ — der fünf stufige Führungswechsel (ADR-0155 §4), `lead: true`. */
  handoverLead(
    id: string,
    body: { requestId: string; target: LeadTarget; prompt: string },
  ): Promise<{ requestId: string; from: string; to: string; state: "arrived" }>;
  /** EPIC-P117 T117.15: die Führung an einer abgegebenen Quelle zurückholen (`lead: "reclaim"`). */
  handoverReclaim(id: string): Promise<{ from: string; requestId: string; state: "reclaimed" }>;
  runEstimate(id: string): Promise<RunEstimate>;
  sessionQueue(id: string): Promise<QueuedPrompt[]>;
  removeQueued(id: string, queueId: string): Promise<{ ok: boolean }>;
  sendQueuedNow(id: string, queueId: string): Promise<Ack>;
  editQueued(id: string, queueId: string, patch: QueuePatch): Promise<Ack>;
  /** Flotten-Sicht (ADR-0017) — die Wiederherstellung liest sie, wenn ein Anbieter ausfällt. */
  fleet(): Promise<{ self: string; hosts: FleetHost[]; sessions: SessionRecord[] }>;
  adapters(): Promise<AdapterInfo[]>;
  /** ADR-0018: null when the adapter has no catalog (free text then);
   * defaultModel is the registration's configured model. */
  /** null bei Fleet-Peers: ADR-0017 gibt Inferenz nicht frei. */
  warmEvo(model: string, signal: AbortSignal): Promise<Response | null>;
  adapterModels(id: string): Promise<{
    models: ModelOption[] | null;
    defaultModel: string | null;
    customIds?: string[];
    catalogError?: string;
  }>;
  /** ADR-0004: one usage snapshot per adapter. */
  adapterUsage(id: string): Promise<AdapterUsage>;
  /** T1.5-8: one prompt-enhance call; costUsd only where the adapter reports a real one. */
  enhancePrompt(adapter: string, project: string, text: string): Promise<EnhanceResult>;
  attachment(id: string): Promise<AttachmentRecord>;
  /** The file itself as an object URL — the token stays in a header, never in a URL. */
  attachmentUrl(id: string): Promise<string>;
  codeMeta(target: string, path: string): Promise<FileMeta>;
  /** Originalbytes als Object-URL — der Token bleibt im Header, nie in einer URL. */
  codeRawUrl(target: string, path: string, rev: string): Promise<string>;
  /** Bytes eines Bildes, das ein Werkzeug gelesen hat — ohne Revisionsprüfung; der Token bleibt im Header. */
  toolImageBlobUrl(target: string, path: string): Promise<string>;
  /** T2.4/T2.6: the approval queue. 501 (approvals not configured on this
   * hub) is "no queue" for callers, not a hard error. */
  approvals(status?: ApprovalStatus): Promise<ApprovalRequest[]>;
  /** T2.5: die Entscheidung einer Freigabe — zählt für das Erststart-Signal (EPIC-P57 T57.9).
   * BUG-0483: `withoutPasskey` gibt eine destruktive Freigabe ausdrücklich ohne Passkey frei. */
  decideApproval(
    id: string,
    decision: "approve" | "reject",
    reason?: string,
    answers?: Record<string, string>,
    options?: { withoutPasskey?: true },
  ): Promise<ApprovalRequest>;
  webauthnAssertOptions(approvalId: string): Promise<unknown>;
  decideApprovalBiometric(
    approvalId: string,
    decision: "approve" | "reject",
    response: unknown,
    reason?: string,
  ): Promise<ApprovalRequest>;
  /** BUG-0483: der Passkey dieses Geräts auf dieser Adresse — die Freigabekarte kennt ihn vor dem Klick. */
  webauthnStatus(): Promise<{ registered: boolean }>;
  webauthnRegisterOptions(): Promise<unknown>;
  webauthnRegisterVerify(response: unknown): Promise<{ ok: boolean }>;
  /** EPIC-P29 T29.6: Workspace-Status (K7-Projektion), Logs, menschlicher Retry, Preview-Ticket. */
  workspaceStatus(id: string): Promise<WorkspaceStatus>;
  workspaceServiceLogs(id: string, serviceId: string): Promise<WorkspaceServiceLogs>;
  workspaceRetry(id: string): Promise<{ ok: boolean; detail?: string }>;
  workspacePreviewTicket(id: string, serviceId: string): Promise<WorkspacePreviewTicket>;
  /** Die Proxy-Basis für iframes: Ticket statt Bearer (ADR-0051 §6). */
  workspaceProxyBase(id: string, serviceId: string): string;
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

/** Die Session-HTTP eines Hosts (T101.25/T112.104): genau die Aufrufe, die die Session-Fläche tätigt.
 *  Früher HubApi & SessionClient; seit shared/api.ts weg ist, lebt alles in SessionClient. */
export type SessionAwareApi = SessionClient;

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
type InterfaceProfile = "chat" | "coding" | "full";

export interface SessionDeviceStore {
  profile: {
    read(): InterfaceProfile | null;
    save(value: InterfaceProfile): void;
    subscribe(listener: () => void): () => void;
  };
  tailCache: TailCache;
  /** Ergebnis einer Übergabe genau einmal abholen (sessionStorage). */
  takeHandOver: (target: string) => AttachmentRecord[];
  /** Lesezeiger „neu seit dem letzten Besuch“ je Gerät. */
  getSeen: (key: string) => number | null;
  markSeen: (key: string, seq: number) => void;
  readDraft: (key: string) => LocalDraft | null;
  writeDraft: (key: string, draft: LocalDraft) => void;
  removeDraft: (key: string) => void;
  /** Wie viel der Chat zeigt (Stufe und Verlaufsfilter in einem Wert). */
  loadChatPreset: () => FilterPreset;
  saveChatPreset: (preset: FilterPreset) => void;
  readTailScroll: (sessionId: string, tab: string) => number | null;
  writeTailScroll: (sessionId: string, tab: string, top: number) => void;
  loadQueueDelivery: () => "queue" | "now";
  saveQueueDelivery: (mode: "queue" | "now") => void;
  /** null = nie gewählt. */
  /** Blieb die Leiste mit der To-do-Liste zuletzt offen? Gilt für das Gerät, nicht je Ansicht. */
  loadRunOpen: () => boolean;
  saveRunOpen: (open: boolean) => void;
  /** P0062: Kopfbereich am Handy zusammengeklappt (Kopfzeile-Chips, Reiter, Infoblock, letzter Auftrag). */
  loadHeadFolded: () => boolean;
  saveHeadFolded: (folded: boolean) => void;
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
  /** EPIC-P126 (ADR-0168): Text in ein gemeldetes Feld legen — „Übernehmen“ schreibt „! …“ ins Antwortfeld. */
  setField: (id: FieldId, text: string) => void;
  touchField: (id: FieldId) => void;
  registerShortcut: (id: string, handler: (event: KeyboardEvent) => void) => () => void;
  openLayer: (kind: "files" | "browser" | "devices") => void;
  copyIntoShelf: (text: string, origin: "eintrag" | "befehl" | "kennung" | "text" | "diktat" | "markierung" | "andere-app") => Promise<boolean>;
}
