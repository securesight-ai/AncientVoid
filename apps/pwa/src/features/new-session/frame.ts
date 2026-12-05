/** P101 T101.11 — injizierte Hub-Status-Callbacks für new-session. */
import { useEffect, useState } from "preact/hooks";
import type { AdapterInfo, AdapterUsage, FleetHost, SessionRecord } from "../../shared/api.ts";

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

export type NewSessionFrame = {
  getHubStatus: () => HubStatus;
  subscribeHubStatus: (fn: () => void) => () => void;
};

let wired: NewSessionFrame | null = null;

export function wireNewSessionFrame(frame: NewSessionFrame): void {
  if (wired) throw new Error("new-session frame already wired");
  wired = frame;
}

function requireFrame(): NewSessionFrame {
  if (!wired) throw new Error("new-session frame not wired");
  return wired;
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
