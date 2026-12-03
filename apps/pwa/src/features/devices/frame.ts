/** P101 T101.11 — injizierte Fenster-/Shell-Callbacks für devices. */
import type { AdapterInfo, AdapterUsage, FleetHost, SessionRecord } from "../../shared/api.ts";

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

export type DevicesFrame = {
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

let wired: DevicesFrame | null = null;

export function wireDevicesFrame(frame: DevicesFrame): void {
  if (wired) throw new Error("devices frame already wired");
  wired = frame;
}

function requireFrame(): DevicesFrame {
  if (!wired) throw new Error("devices frame not wired");
  return wired;
}

export function openPopout(target: PopoutTarget): Promise<PopoutResult> {
  return requireFrame().openPopout(target);
}
export function getHubStatus(): HubStatus {
  return wired?.getHubStatus() ?? EMPTY;
}
