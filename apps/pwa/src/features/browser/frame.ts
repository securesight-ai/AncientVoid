/** P101 T101.11 — injizierte Fenster-/Shell-Callbacks für browser. */
import { useEffect, useState } from "preact/hooks";
import type { AdapterInfo, AdapterUsage, FleetHost, SessionRecord } from "../../shared/api.ts";

export type OpenContentRef = {
  sessionId: string;
  hostId?: string;
  content?: Record<string, unknown> & { kind: string };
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

export type BrowserFrame = {
  openContent: (ref: OpenContentRef) => boolean;
  openPopout: (target: PopoutTarget) => Promise<PopoutResult>;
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

let wired: BrowserFrame | null = null;

export function wireBrowserFrame(frame: BrowserFrame): void {
  if (wired) throw new Error("browser frame already wired");
  wired = frame;
}

function requireFrame(): BrowserFrame {
  if (!wired) throw new Error("browser frame not wired");
  return wired;
}

export function openWorkspaceContent(ref: OpenContentRef): boolean {
  return requireFrame().openContent(ref);
}
export function openPopout(target: PopoutTarget): Promise<PopoutResult> {
  return requireFrame().openPopout(target);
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
