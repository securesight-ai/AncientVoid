/**
 * P101 T101.11 — von app/ injizierte Fenster-/Shell-Callbacks.
 * Features importieren nicht aus app/; app verdrahtet einmal beim Start.
 */
import type { NormalizedEvent } from "@ancientvoid/contracts";
import type { ComponentChildren, FunctionComponent } from "preact";
import { createContext } from "preact";
import { useContext, useEffect, useState } from "preact/hooks";
import type { SessionTab } from "../domain/session-tab.ts";
import type { SessionRecord } from "../domain/session-dto.ts";
import type { AdapterInfo, AdapterUsage, ApprovalRequest, FleetHost } from "../domain/hub-dto.ts";
import type { SessionAwareApi, SessionDeviceStore, SessionShellKit } from "./ports.ts";

export type OpenContentRef = {
  sessionId: string;
  hostId?: string;
  content?:
    | { kind: "session"; tab: SessionTab; file?: string; code?: { path: string; line: number | null }; seq?: number; seqAt?: number }
    | { kind: "page"; page: string; vaultFile?: string; vaultTab?: "wissen"; hash?: string }
    | { kind: "file"; target: string; path: string; sha?: string }
    | { kind: "search" }
    | { kind: "browser" }
    | { kind: "devices" };
};

export type PopoutTarget = Record<string, unknown> & { kind: string };
export type PopoutResult = "opened" | "focused" | "blocked";

export type HubStatus = {
  connected: boolean;
  error: string;
  lastOkAt: number | null;
  sessions: SessionRecord[];
  hosts: FleetHost[];
  pendingApprovals: number;
  questionSessions: string[];
  adapters: AdapterInfo[];
  usage: Record<string, AdapterUsage>;
};

export type SessionViewKind = "changes" | "files" | "report" | "forge" | "search" | "environment";

export type FilesOpenPath = {
  sessionId: string;
  path: string;
  hostId?: string | null;
  sha?: string;
};

/** T112.67: Composer ohne Feature→Feature-Import. */
export type SessionComposerKit = {
  Composer: (props: Record<string, unknown>) => ComponentChildren;
  leseVerlauf: (sessionId: string) => string[];
  verlaufAuffrischen: (sessionId: string, ereignisse: readonly unknown[]) => string[];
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

export type SessionAttachmentsKit = {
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
export type SessionCodeKit = {
  CodePane: (props: {
    sessionId: string;
    hostId: string | null;
    initial?: { path: string; line: number | null };
    onOpenDiff: () => void;
    active?: boolean;
  }) => ComponentChildren;
};

/** T112.89: Suche ohne Feature→search-Import. */
export type SessionSearchKit = {
  SearchPane: (props: {
    project: string;
    sessionId: string;
    hostId: string | null;
    onJumpToSeq?: (seq: number) => void;
  }) => ComponentChildren;
};

/** T112.94: Git-Graph ohne Feature→git-graph-Import. */
/** Der Ausschnitt der Loop-Sicht, den die Session selbst liest (Rest bleibt beim Loop-Feature). */
interface SessionLoopView {
  readonly mode: string | null;
  readonly line: string | null;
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
    api: unknown;
    onError: (message: string) => void;
    factory?: { role: string; partner: string } | null;
    hostId?: string | null;
  }>;
};

export type SessionFilesKit = {
  FileViewer: FunctionComponent<{ target: string; path: string; hostId?: string | null; sessionId?: string | null; initialMode?: "rendered" }>;
  formatBytes: (n: number) => string;
};

export type SessionGraphKit = {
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
export type SessionForgeKit = {
  ForgePanel: (props: {
    session: { id: string; project: string; adapter: string; hostId?: string };
    onOpenSession: (id: string) => void;
  }) => ComponentChildren;
};

/** T112.83: Freigabe-Karte ohne Feature→approvals-Import. */
export type SessionApprovalsKit = {
  ApprovalCard: (props: {
    req: ApprovalRequest;
    onDecided: () => void;
    api?: SessionAwareApi;
  }) => ComponentChildren;
};

export type SessionFrame = {
  openContent: (ref: OpenContentRef) => boolean;
  openPopout: (target: PopoutTarget, drop?: { left: number; top: number }) => Promise<PopoutResult>;
  postWindowMessage: (msg: { type: string; id: string; target?: PopoutTarget }) => void;
  useOpenWindows: () => Record<string, { id: string; target: PopoutTarget; lastSeen: number }>;
  windowFor: (
    registry: Record<string, { id: string; target: PopoutTarget; lastSeen: number }>,
    target: PopoutTarget,
  ) => { id: string; target: PopoutTarget; lastSeen: number } | undefined;
  viewKindOfTab: (tab: string) => SessionViewKind | null;
  viewLabel: Record<SessionViewKind, string>;
  DetachButton: (props: { target: PopoutTarget; label: string; onDetached?: () => void; class?: string }) => ComponentChildren;
  PhoneWindowMenuItem: (props: { run: (fn: () => void) => void }) => ComponentChildren;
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
};

const EMPTY_HUB: HubStatus = {
  connected: true,
  error: "",
  lastOkAt: null,
  sessions: [],
  hosts: [],
  pendingApprovals: 0,
  questionSessions: [],
  adapters: [],
  usage: {},
};

let wired: SessionFrame | null = null;

/** Composition Root (app/) ruft das einmal beim Boot. */
export function wireSessionFrame(frame: SessionFrame): void {
  if (wired) throw new Error("session frame already wired");
  wired = frame;
}

function requireFrame(): SessionFrame {
  if (!wired) throw new Error("session frame not wired");
  return wired;
}

export function openWorkspaceContent(ref: OpenContentRef): boolean {
  return requireFrame().openContent(ref);
}

export function openPopout(target: PopoutTarget, drop?: { left: number; top: number }): Promise<PopoutResult> {
  return requireFrame().openPopout(target, drop);
}

export function postWindowMessage(msg: { type: string; id: string; target?: PopoutTarget }): void {
  requireFrame().postWindowMessage(msg);
}

export function useOpenWindows(): Record<string, { id: string; target: PopoutTarget; lastSeen: number }> {
  return requireFrame().useOpenWindows();
}

export function windowFor(
  registry: Record<string, { id: string; target: PopoutTarget; lastSeen: number }>,
  target: PopoutTarget,
): { id: string; target: PopoutTarget; lastSeen: number } | undefined {
  return requireFrame().windowFor(registry, target);
}

export function viewKindOfTab(tab: string): SessionViewKind | null {
  return requireFrame().viewKindOfTab(tab);
}

export function viewLabelOf(kind: SessionViewKind): string {
  return requireFrame().viewLabel[kind];
}

export function DetachButton(props: { target: PopoutTarget; label: string; onDetached?: () => void; class?: string }): ComponentChildren {
  return requireFrame().DetachButton(props);
}

export function PhoneWindowMenuItem(props: { run: (fn: () => void) => void }): ComponentChildren {
  return requireFrame().PhoneWindowMenuItem(props);
}

export function getHubStatus(): HubStatus {
  return wired?.getHubStatus() ?? EMPTY_HUB;
}

export function publishHubStatus(next: Partial<HubStatus>): void {
  requireFrame().publishHubStatus(next);
}

export function openFilesPath(detail: FilesOpenPath): void {
  requireFrame().openFilesPath(detail);
}

export function sessionHash(sessionId: string, hostId?: string | null, seq?: number | null): string {
  return requireFrame().sessionHash(sessionId, hostId, seq);
}

export function fileHash(sessionId: string, path: string, hostId?: string | null): string {
  return requireFrame().fileHash(sessionId, path, hostId);
}

export function sessionDevice(): SessionDeviceStore {
  return requireFrame().device;
}

export { seenKey } from "../domain/seen-key.ts";
export const takeHandOver = (target: string) => sessionDevice().takeHandOver(target);
export const getSeen = (key: string) => sessionDevice().getSeen(key);
export const markSeen = (key: string, seq: number) => sessionDevice().markSeen(key, seq);

export function sessionApiFor(hostId?: string | null): SessionAwareApi {
  return requireFrame().sessionApiFor(hostId);
}

export function sessionTailToken(): string {
  return requireFrame().tailToken();
}

export function sessionMotion(): SessionFrame["motion"] {
  return requireFrame().motion;
}

export function sessionComposer(): SessionComposerKit {
  return requireFrame().composer;
}

export function sessionAttachments(): SessionAttachmentsKit {
  return requireFrame().attachments;
}

export function sessionCode(): SessionCodeKit {
  return requireFrame().code;
}

export function sessionSearch(): SessionSearchKit {
  return requireFrame().search;
}
export function sessionFiles(): SessionFilesKit {
  return requireFrame().files;
}
export function sessionGraph(): SessionGraphKit {
  return requireFrame().graph;
}
export function sessionLoops(): SessionLoopsKit {
  return requireFrame().loops;
}
export function sessionGitGraph(): SessionGitGraphKit {
  return requireFrame().gitGraph;
}

export function sessionForge(): SessionForgeKit {
  return requireFrame().forge;
}

export function sessionApprovals(): SessionApprovalsKit {
  return requireFrame().approvals;
}

export function useHubStatus(everyMs = 1000): HubStatus {
  const frame = requireFrame();
  const [snapshot, setSnapshot] = useState(frame.getHubStatus);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const flush = () => {
      timer = null;
      setSnapshot(frame.getHubStatus());
    };
    const onChange = () => {
      if (timer === null) timer = setTimeout(flush, everyMs);
    };
    const off = frame.subscribeHubStatus(onChange);
    flush();
    return () => {
      off();
      if (timer !== null) clearTimeout(timer);
    };
  }, [everyMs, frame]);
  return snapshot;
}

/** Optional context for tests that prefer Provider over module wire. */
const SessionFrameContext = createContext<SessionFrame | null>(null);
function useSessionFrame(): SessionFrame {
  return useContext(SessionFrameContext) ?? requireFrame();
}

export function SpeakButton(props: { text: string }): ComponentChildren {
  return requireFrame().SpeakButton(props);
}

export function openNewSession(): void {
  requireFrame().openNewSession();
}

export function sessionShell(): SessionShellKit {
  return requireFrame().shell;
}
