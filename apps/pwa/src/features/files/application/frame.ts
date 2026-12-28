import type { SessionSource } from "../domain/source-filter.ts";
import type { FileDraftStore, FilesApi, FilesStateStore } from "./ports.ts";
import type { FilesBasket } from "./basket.ts";
import type { FilesOpenRequests } from "./open-requests.ts";

/** Kopie aus app/workspace/content.ts (EPIC-P112 T112.146): Kachelinhalt, wie das Raster ihn oeffnet. */
type OpenContent =
  | { kind: "page"; page: "new" | "approvals" | "settings" | "media" | "analyse" | "pc" | "status" | "vault" | "swarms" | "fabric" | "automationen" | "statistics" | "terminal" | "releasenotes" | "pentest" | "mockups" | "netz"; vaultFile?: string; vaultTab?: "wissen"; statTab?: "hosts" | "metriken" | "inferenz" | "evaluation"; hash?: string }
  | { kind: "session"; tab: "chat" | "verlauf" | "bericht" | "diff" | "graph" | "git" | "datei" | "forge" | "suche" | "code" | "umgebung"; file?: string; code?: { path: string; line: number | null }; seq?: number; seqAt?: number }
  | { kind: "file"; target: string; path: string; sha?: string }
  | { kind: "search" }
  | { kind: "browser" }
  | { kind: "devices" };

type OpenContentRef = {
  sessionId: string;
  hostId?: string;
  content?: OpenContent;
};
/** Kopie aus app/windows/protocol.ts (EPIC-P112 T112.146): Fensterziel, wie die Fensterliste es fuehrt. */
type PopoutTarget =
  | { kind: "session"; sessionId: string; hostId?: string }
  | { kind: "changes" | "files" | "report" | "forge" | "search" | "environment"; sessionId: string; hostId?: string }
  | { kind: "queue" }
  | { kind: "nyx" }
  | { kind: "chat" }
  | { kind: "tool"; page: "settings" | "media" | "analyse" | "pc" | "status" | "vault" | "swarms" | "fabric" | "automationen" | "statistics" | "terminal" | "releasenotes" | "pentest" | "mockups" | "netz" }
  | { kind: "graph"; sessionId: string; hostId?: string }
  | { kind: "file"; sessionId?: string; project?: string; path: string; hostId?: string }
  | { kind: "vault"; path?: string }
  | { kind: "browser"; sessionId: string; hostId?: string }
  | { kind: "device" }
  | { kind: "filetree" };

type PopoutResult = "opened" | "focused" | "blocked";
export type DropPoint = { left: number; top: number };
/** Was die Dateiansichten vom Hub-Stand lesen. */
export type HubStatus = {
  sessions: SessionSource[];
  hosts: { hostId: string; label?: string | null; state: string }[];
};

export type FilesShell = {
  openContent: (ref: OpenContentRef) => boolean;
  openPopout: (target: PopoutTarget, drop?: DropPoint) => Promise<PopoutResult>;
  canDetach: () => boolean;
  pointerOutside: (x: number, y: number, view: { width: number; height: number }) => boolean;
  getHubStatus: () => HubStatus;
  subscribeHubStatus: (fn: () => void) => () => void;
  onFilesLayerOpen: (fn: () => void) => () => void;
  onToggleShortcut: (fn: (e: KeyboardEvent) => void) => () => void;
  createPollLoop: CreatePollLoop;
  projectName: (path: string) => string | undefined;
  projectTail: (path: string, parts: number) => string;
  /** Befund als Quellenchip in den Composer der Session legen. */
  addCodeSource: (sessionId: string, ref: { id: string; label: string; excerpt: string; path: string; line: number }) => void;
};

/** Port: die Abruf-Schleife der App — nie überlappend, mit Frist; `null` als Takt lässt sie ruhen. */
type CreatePollLoop = (
  run: (signal: AbortSignal) => Promise<void>,
  everyMs: () => number | null,
  deadlineMs: number,
) => { start(): void; stop(): void; restart(): Promise<void> };

export type FilesFrame = FilesShell & {
  apiFor: (hostId: string | null | undefined) => FilesApi;
  state: FilesStateStore;
  drafts: FileDraftStore;
  basket: FilesBasket;
  openRequests: FilesOpenRequests;
};
