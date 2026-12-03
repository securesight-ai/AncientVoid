/** P101 T101.11 — injizierte Hub-Status-Callbacks für automations. */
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

export type AutomationsFrame = {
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

let wired: AutomationsFrame | null = null;

export function wireAutomationsFrame(frame: AutomationsFrame): void {
  if (wired) throw new Error("automations frame already wired");
  wired = frame;
}

function requireFrame(): AutomationsFrame {
  if (!wired) throw new Error("automations frame not wired");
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

export function getHubStatus(): HubStatus {
  return wired?.getHubStatus() ?? EMPTY;
}
