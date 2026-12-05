import { useEffect, useState } from "preact/hooks";
import type { AdapterInfo, AdapterUsage, FleetHost, SessionRecord } from "../../shared/api.ts";

/**
 * EPIC-P23 T23.2: what the status bar shows about the hub. `App` already polls sessions, fleet and
 * approvals every 3 s and publishes its result here — no second loop, no second request.
 * EPIC-P34 T34.2: the tool pane (settings, media, status …) reads adapters and usage from here, too.
 */
export interface HubStatus {
  /** False after the second failed poll in a row (BUG-0045: one failure is no outage). */
  connected: boolean;
  error: string;
  /** Timestamp of the last successful poll, null before the first. */
  lastOkAt: number | null;
  sessions: SessionRecord[];
  hosts: FleetHost[];
  pendingApprovals: number;
  /** EPIC-P43 T43.2: Sessions, deren offene Anfrage eine Rückfrage des Agenten ist (Anzeigezustand „Frage“). */
  questionSessions: string[];
  adapters: AdapterInfo[];
  usage: Record<string, AdapterUsage>;
}

let hub: HubStatus = { connected: true, error: "", lastOkAt: null, sessions: [], hosts: [], pendingApprovals: 0, questionSessions: [], adapters: [], usage: {} };
const subscribers = new Set<() => void>();

export function publishHubStatus(next: Partial<HubStatus>): void {
  hub = { ...hub, ...next };
  // EPIC-P43 T43.2 (K10): ohne Verbindung halten Atmen und Schimmer an (36-motion.css).
  if (next.connected !== undefined && typeof document !== "undefined") document.documentElement.dataset.conn = next.connected ? "on" : "off";
  subscribers.forEach((fn) => fn());
}

export function getHubStatus(): HubStatus {
  return hub;
}

/** P101 T101.11: Composition Root verdrahtet Feature-Frames. */
export function subscribeHubStatus(fn: () => void): () => void {
  subscribers.add(fn);
  return () => {
    subscribers.delete(fn);
  };
}

/** Re-renders at most once per `everyMs` however often `App` publishes. */
export function useHubStatus(everyMs = 1000): HubStatus {
  const [snapshot, setSnapshot] = useState(hub);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const flush = () => {
      timer = null;
      setSnapshot(hub);
    };
    const onChange = () => {
      if (timer === null) timer = setTimeout(flush, everyMs);
    };
    subscribers.add(onChange);
    flush();
    return () => {
      subscribers.delete(onChange);
      if (timer !== null) clearTimeout(timer);
    };
  }, [everyMs]);
  return snapshot;
}
