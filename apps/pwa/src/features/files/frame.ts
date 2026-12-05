/** P101 T101.11 — injizierte Fenster-/Shell-Callbacks für files. */
import { useEffect, useState } from "preact/hooks";
import type { AdapterInfo, AdapterUsage, FleetHost, SessionRecord } from "../../shared/api.ts";

export type OpenContentRef = {
  sessionId: string;
  hostId?: string;
  content?: Record<string, unknown> & { kind: string };
};
export type PopoutTarget = Record<string, unknown> & { kind: string };
export type PopoutResult = "opened" | "focused" | "blocked";
export type DropPoint = { left: number; top: number };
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

export type FilesFrame = {
  openContent: (ref: OpenContentRef) => boolean;
  openPopout: (target: PopoutTarget, drop?: DropPoint) => Promise<PopoutResult>;
  canDetach: () => boolean;
  pointerOutside: (x: number, y: number, view: { width: number; height: number }) => boolean;
  getHubStatus: () => HubStatus;
  subscribeHubStatus: (fn: () => void) => () => void;
};

const EMPTY: HubStatus = {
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

let wired: FilesFrame | null = null;

export function wireFilesFrame(frame: FilesFrame): void {
  if (wired) throw new Error("files frame already wired");
  wired = frame;
}

function requireFrame(): FilesFrame {
  if (!wired) throw new Error("files frame not wired");
  return wired;
}

export function openWorkspaceContent(ref: OpenContentRef): boolean {
  return requireFrame().openContent(ref);
}
export function openPopout(target: PopoutTarget, drop?: DropPoint): Promise<PopoutResult> {
  return requireFrame().openPopout(target, drop);
}
export function canDetach(): boolean {
  return requireFrame().canDetach();
}
export function pointerOutside(x: number, y: number, view: { width: number; height: number }): boolean {
  return requireFrame().pointerOutside(x, y, view);
}
export function getHubStatus(): HubStatus {
  return wired?.getHubStatus() ?? EMPTY;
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
