import type { SessionSource } from "../domain/source-filter.ts";
import type { FilesApi, FilesStateStore } from "./ports.ts";

export type OpenContentRef = {
  sessionId: string;
  hostId?: string;
  content?: Record<string, unknown> & { kind: string };
};
export type PopoutTarget = Record<string, unknown> & { kind: string };
export type PopoutResult = "opened" | "focused" | "blocked";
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
  projectName: (path: string) => string | undefined;
  projectTail: (path: string, parts: number) => string;
  /** Befund als Quellenchip in den Composer der Session legen. */
  addCodeSource: (sessionId: string, ref: { id: string; label: string; excerpt: string; path: string; line: number }) => void;
};

export type FilesFrame = FilesShell & {
  apiFor: (hostId: string | null | undefined) => FilesApi;
  state: FilesStateStore;
};

let wired: FilesFrame | null = null;

export function wireFilesFrame(frame: FilesFrame): void {
  wired = frame;
}

export function resetFilesFrame(): void {
  wired = null;
}

export function filesFrame(): FilesFrame {
  if (!wired) throw new Error("files frame not wired");
  return wired;
}

export function openWorkspaceContent(ref: OpenContentRef): boolean {
  return filesFrame().openContent(ref);
}
export function openPopout(target: PopoutTarget, drop?: DropPoint): Promise<PopoutResult> {
  return filesFrame().openPopout(target, drop);
}
export function canDetach(): boolean {
  return filesFrame().canDetach();
}
export function pointerOutside(x: number, y: number, view: { width: number; height: number }): boolean {
  return filesFrame().pointerOutside(x, y, view);
}
export function getHubStatus(): HubStatus {
  return wired?.getHubStatus() ?? { sessions: [], hosts: [] };
}
