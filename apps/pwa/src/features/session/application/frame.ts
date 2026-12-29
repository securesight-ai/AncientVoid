/**
 * P101 T101.11 — von app/ injizierte Fenster-/Shell-Callbacks.
 * Features importieren nicht aus app/; app verdrahtet einmal beim Start.
 */
import type { AccessKind, NormalizedEvent } from "@ancientvoid/contracts";
import type { ComponentChildren, FunctionComponent } from "preact";
import type { SessionTab } from "../domain/session-tab.ts";
import type { AttachmentRecord, SessionRecord } from "../domain/session-dto.ts";
import type { AdapterInfo, AdapterUsage, ApprovalRequest, FleetHost } from "../domain/hub-dto.ts";
import type { SessionAwareApi, SessionDeviceStore, SessionShellKit } from "./ports.ts";
import type { PromptEreignis, SlashCommand } from "./composer-facade.ts";
import type { CodeSearchBus } from "./code-search-request.ts";
import type { StatusNotesStore } from "./status-notes.ts";

export type OpenContentRef = {
  sessionId: string;
  hostId?: string;
  content?:
    | { kind: "session"; tab: SessionTab; file?: string; code?: { path: string; line: number | null }; seq?: number; seqAt?: number }
    | { kind: "page"; page: SessionToolPageId; vaultFile?: string; vaultTab?: "wissen"; hash?: string }
    | { kind: "file"; target: string; path: string; sha?: string }
    | { kind: "search" }
    | { kind: "browser" }
    | { kind: "devices" };
};

// Kopie aus app/route.ts (EPIC-P112 T112.146): die Seiten, die ein Werkzeug-Fenster zeigen kann.
type SessionToolPageId = "settings" | "media" | "analyse" | "pc" | "status" | "vault" | "swarms" | "fabric" | "automationen" | "statistics" | "terminal" | "releasenotes" | "pentest" | "mockups" | "netz";
// Kopie aus app/windows/protocol.ts (EPIC-P112 T112.146): Fensterziel, wie die Fensterliste es führt.
// Die Session reicht die Liste zwischen `useOpenWindows` und `windowFor` durch — beide Seiten müssen dieselbe Union sehen.
export type PopoutTarget =
  | { kind: "session"; sessionId: string; hostId?: string }
  | { kind: SessionViewKind; sessionId: string; hostId?: string }
  | { kind: "queue" }
  | { kind: "nyx" }
  | { kind: "chat" }
  | { kind: "tool"; page: SessionToolPageId }
  | { kind: "graph"; sessionId: string; hostId?: string }
  | { kind: "file"; sessionId?: string; project?: string; path: string; hostId?: string }
  | { kind: "vault"; path?: string }
  | { kind: "browser"; sessionId: string; hostId?: string }
  | { kind: "device" }
  | { kind: "filetree" }
  | { kind: "app"; appId: string };

/** Ein offenes Fenster, wie die Fensterliste es kennt. */
interface OpenWindow {
  id: string;
  target: PopoutTarget;
  lastSeen: number;
}

/** Was die Sessionfläche einem Fenster sagt: komm nach vorn, komm zurück. */
interface SessionWindowMessage {
  type: "focus" | "recall";
  id: string;
}

type PopoutResult = "opened" | "focused" | "blocked";

/** Ein Feld der Aktionsleiste im Kopf; die App liefert Wort und Handlung, das Feature die Form. */
export type HeadItem = (label: string, run: () => void) => ComponentChildren;

export type HubStatus = {
  connected: boolean;
  error: string;
  lastOkAt: number | null;
  sessions: SessionRecord[];
  hosts: FleetHost[];
  pendingApprovals: number;
  approvals: ApprovalRequest[];
  questionSessions: string[];
  adapters: AdapterInfo[];
  usage: Record<string, AdapterUsage>;
};

export type SessionViewKind = "changes" | "files" | "report" | "forge" | "search" | "environment";

type FilesOpenPath = {
  sessionId: string;
  path: string;
  hostId?: string | null;
  sha?: string;
};

/** T112.67: Composer ohne Feature→Feature-Import — genau die Eigenschaften, die die Antwortfläche setzt. */
type SessionComposerKit = {
  Composer: (props: {
    value: string;
    onChange: (v: string) => void;
    fieldId: "reply";
    historyScope: string;
    historyTick: number;
    placeholder: string;
    disabled: boolean;
    adapter: string;
    project: string;
    adapterEnhance: boolean | undefined;
    commands: readonly SlashCommand[] | undefined;
    commandScope: "steer";
    onSubmit?: () => void;
    attachments: AttachmentRecord[];
    onAttachmentsChange: (next: AttachmentRecord[]) => void;
    hostId?: string | null;
    sourceTarget: string;
    historyLead: ComponentChildren;
    extraActions: ComponentChildren;
  }) => ComponentChildren;
  leseVerlauf: (sessionId: string) => string[];
  verlaufAuffrischen: (sessionId: string, ereignisse: readonly PromptEreignis[]) => string[];
  verlaufErweitern: (sessionId: string, text: string) => string[];
};

/** T112.78: Anhänge ohne Feature→attachments-Import. */
export type SessionAttachmentRef = {
  id: string;
  name: string;
  mimeType: string;
  kind: string;
  bytes: number;
  method?: string | null;
};

type SessionAttachmentsKit = {
  renderChips: (props: { refs: SessionAttachmentRef[]; hostId?: string | null }) => ComponentChildren;
  renderLightbox: (props: {
    title: string;
    meta?: string;
    onClose: () => void;
    download?: { href: string; name: string };
    children: ComponentChildren;
  }) => ComponentChildren;
};

/** T112.79: Code-Pane ohne Feature→code-Import. */
type SessionCodeKit = {
  CodePane: (props: {
    sessionId: string;
    hostId: string | null;
    initial?: { path: string; line: number | null };
    onOpenDiff: () => void;
    active?: boolean;
  }) => ComponentChildren;
};

/** T112.89: Suche ohne Feature→search-Import. */
type SessionSearchKit = {
  SearchPane: (props: {
    project: string;
    sessionId: string;
    hostId: string | null;
    onJumpToSeq?: (seq: number) => void;
  }) => ComponentChildren;
};

/** T112.94: Git-Graph ohne Feature→git-graph-Import. */
// Kopie aus features/loops/domain/loop-view.ts (EPIC-P112 T112.146): die Session reicht die Sicht an
// Badge, Panel und Pause-Regel zurück; gelesen werden selbst nur `mode` und `line`.
interface SessionLoopGate {
  name: string;
  state: string;
  detail?: string;
}

interface SessionLoopTask {
  id: string;
  text: string;
  status: "open" | "current" | "done";
}

type SessionLoopLiveState = "starting" | "working" | "checking" | "review" | "ci" | "merge" | "gate" | "waiting" | "blocked" | "done";

interface SessionLoopLive {
  state: SessionLoopLiveState;
  since: string;
  beat: string;
  running: boolean;
  turn: number | null;
  maxTurns: number | null;
  exit: number | null;
  repair: { attempt: number; of: number | null; gate: string } | null;
  gate: string | null;
  reason: string | null;
  prUrl: string | null;
}

interface SessionLoopView {
  readonly line: string | null;
  readonly mode: string | null;
  readonly activity: string | null;
  readonly paused: boolean;
  readonly progress: { done: number; total: number; phase: string | null; step: string | null; source: string | null } | null;
  readonly tasks: SessionLoopTask[];
  readonly gate: SessionLoopGate | null;
  readonly gates: SessionLoopGate[];
  readonly live: SessionLoopLive | null;
  readonly lastDone: { task: string; text: string } | null;
  readonly hold: string | null;
  readonly broken: string[];
  readonly stats: { completed: number; inProgress: number } | null;
  readonly report: { text: string | null; blob: string | null; counts: Record<string, number> } | null;
  readonly notices: { level: string; reason: string; at: string; fundstelle?: string }[];
  readonly intake: { status: string | null; ready: boolean; next: string | null } | null;
  readonly lauf: { task: string | null; phase: string | null } | null;
  readonly lastCommand: string | null;
  readonly orchestrator: { userGates: Record<string, boolean>; note: string | null } | null;
}

export type SessionLoopsKit = {
  deriveLoopView: (events: readonly NormalizedEvent[]) => SessionLoopView;
  loopPaused: (view: SessionLoopView, sessionStatus?: string) => boolean;
  LoopBadge: FunctionComponent<{ adapter: string; view: SessionLoopView; parked?: boolean }>;
  LoopPanel: FunctionComponent<{
    sessionId: string;
    adapter: string;
    view: SessionLoopView;
    sessionStatus?: string;
    disabled: boolean;
    api: SessionAwareApi;
    onError: (message: string) => void;
    factory?: { role: string; partner: string } | null;
    hostId?: string | null;
  }>;
};

type SessionFilesKit = {
  FileViewer: FunctionComponent<{ target: string; path: string; hostId?: string | null; sessionId?: string | null; initialMode?: "rendered" }>;
  formatBytes: (n: number) => string;
};

type SessionGraphKit = {
  GraphPane: FunctionComponent<{ target: string; hostId?: string | null; onOpenFile: (path: string) => void; onFullscreen?: (full: boolean) => void }>;
};

export type SessionGitGraphKit = {
  GitGraphPane: (props: {
    target: string;
    hostId: string | null;
    sessionId: string | null;
    onOpenPath?: (path: string, sha?: string) => void;
  }) => ComponentChildren;
};

/** T112.82: Forge-Panel ohne Feature→forge-Import. */
type SessionForgeKit = {
  ForgePanel: (props: {
    session: { id: string; project: string; adapter: string; hostId?: string };
    onOpenSession: (id: string) => void;
  }) => ComponentChildren;
};

/** T112.83: Freigabe-Karte ohne Feature→approvals-Import. */
type SessionApprovalsKit = {
  ApprovalCard: (props: {
    req: ApprovalRequest;
    onDecided: () => void;
    api?: SessionAwareApi;
  }) => ComponentChildren;
};

export type SessionFrame = {
  openContent: (ref: OpenContentRef) => boolean;
  openPopout: (target: PopoutTarget, drop?: { left: number; top: number }) => Promise<PopoutResult>;
  postWindowMessage: (msg: SessionWindowMessage) => void;
  useOpenWindows: () => Record<string, OpenWindow>;
  windowFor: (registry: Record<string, OpenWindow>, target: PopoutTarget) => OpenWindow | undefined;
  viewKindOfTab: (tab: string) => SessionViewKind | null;
  viewLabel: Record<SessionViewKind, string>;
  DetachButton: (props: { target: PopoutTarget; label: string; onDetached?: () => void; class?: string }) => ComponentChildren;
  PhoneWindowMenuItem: (props: { item: HeadItem }) => ComponentChildren;
  getHubStatus: () => HubStatus;
  publishHubStatus: (next: Partial<HubStatus>) => void;
  subscribeHubStatus: (fn: () => void) => () => void;
  /** P101 T101.12: Datei im Explorer ohne Feature→Feature-Import. */
  openFilesPath: (detail: FilesOpenPath) => void;
  /** P101 T101.24: Hash-Helfer ohne Feature→app/route-Import. */
  sessionHash: (sessionId: string, hostId?: string | null, seq?: number | null) => string;
  fileHash: (sessionId: string, path: string, hostId?: string | null) => string;
  /** T112.102b: Gerätezustand und Session-HTTP (Implementierung in infrastructure/). */
  device: SessionDeviceStore;
  sessionApiFor: (hostId?: string | null) => SessionAwareApi;
  /** Token dieser App-Instanz für die Live-Verbindung (T112.127). */
  tailToken: () => string;
  /** Zählanimation: nur, wenn Bewegung an ist. */
  /** Vorlesen-Knopf (approvals-Feature, ein Player). */
  SpeakButton: (props: { text: string }) => ComponentChildren;
  /** Öffnet das Formular „Neue Session“. */
  openNewSession: () => void;
  shell: SessionShellKit;
  motion: { allowed: () => boolean; step: (shown: number, target: number, elapsedMs: number) => number };
  /** T112.67: Composer ohne Feature→Feature-Import. */
  composer: SessionComposerKit;
  /** T112.78: Anhänge ohne Feature→attachments-Import. */
  attachments: SessionAttachmentsKit;
  /** T112.79: Code ohne Feature→code-Import. */
  code: SessionCodeKit;
  /** T112.82: Forge ohne Feature→forge-Import. */
  forge: SessionForgeKit;
  search: SessionSearchKit;
  gitGraph: SessionGitGraphKit;
  graph: SessionGraphKit;
  files: SessionFilesKit;
  loops: SessionLoopsKit;
  /** T112.83: Freigaben ohne Feature→approvals-Import. */
  approvals: SessionApprovalsKit;
  /** Code-Suche in der Session: Anfragen der Befehlsleiste an die offene Ansicht. */
  codeSearch: CodeSearchBus;
  /** Persönliche Arbeitsnotiz je Session. */
  statusNotes: StatusNotesStore;
  /** Chat-Fassade: die Blase in der Sitzungskopfleiste; nur wenn dieser Hub einen Chat anbietet. */
  chatEntry?: (item: HeadItem) => ComponentChildren;
  /** EPIC-P124 T124.5: Vorschlag für einen Zugang — die Karte im Chat. Fenster und Ablehnen bringt die App-Verdrahtung bei (Feature `access`). */
  accessProposals?: AccessProposalPort | undefined;
};

/** EPIC-P124 T124.5: was die Karte eines Zugangsvorschlags der App sagt. */
export type AccessProposalPort = {
  /** Öffnet den Vorschlag: das Fenster der Eingabe-Origin oder, was die Lage erlaubt. */
  open(proposalId: string): void;
  setup?(name: string, access: AccessKind | undefined, present: boolean): void;
  /** Lehnt ab. false: er war nicht mehr offen. */
  reject(proposalId: string): Promise<boolean>;
};
