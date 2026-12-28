import { useEffect, useState } from "preact/hooks";
import type { AdapterInfo, AdapterUsage, ApprovalRequest, FleetHost, SessionRecord } from "../api.ts";

/** Der eine Verbindungszustand der App; Punkt, Nyx, Badge, Fehlerkarte und Toast lesen nur ihn. */
type HubConnection = "connected" | "reconnecting" | "disconnected";

/**
 * EPIC-P23 T23.2: what the shell knows about the hub. `hub-poll.ts` is the only loop that fills it —
 * no second loop, no second request.
 * EPIC-P34 T34.2: the tool pane (settings, media, status …) reads adapters and usage from here, too.
 */
export interface HubStatus {
  connection: HubConnection;
  /** Abgeleitet aus `connection` — wird nie einzeln gesetzt. */
  connected: boolean;
  /** Der Hub antwortet, aber die Übersicht lädt wiederholt nicht. Eine Trennung steht in `connection`. */
  error: string;
  /** Stand der gezeigten Daten: letzter frischer Abruf, beim Offline-Start der Zeitpunkt der gespeicherten Antwort. */
  lastOkAt: number | null;
  /** Falsch, bis es zum ersten Mal eine Sessionliste gab. */
  loaded: boolean;
  sessions: SessionRecord[];
  hosts: FleetHost[];
  /** Offene Freigaben und Fragen dieses Hubs. */
  approvals: ApprovalRequest[];
  pendingApprovals: number;
  /** EPIC-P43 T43.2: Sessions, deren offene Anfrage eine Rückfrage des Agenten ist (Anzeigezustand „Frage“). */
  questionSessions: string[];
  adapters: AdapterInfo[];
  usage: Record<string, AdapterUsage>;
}

export const EMPTY_HUB_STATUS: Readonly<HubStatus> = {
  connection: "connected", connected: true, error: "", lastOkAt: null, loaded: false, sessions: [], hosts: [], approvals: [],
  pendingApprovals: 0, questionSessions: [], adapters: [], usage: {},
};

const KEYS = Object.keys(EMPTY_HUB_STATUS) as (keyof HubStatus)[];

let hub: HubStatus = { ...EMPTY_HUB_STATUS };
const subscribers = new Set<() => void>();

/** Ein erreichbarer Host trägt bei jedem Abruf eine neue Sync-Zeit — das ist keine Änderung, die jemand sieht. */
const withoutSyncTime = (key: string, value: unknown) => {
  const host = value as Partial<FleetHost> | null;
  return key !== "" && host && typeof host === "object" && host.state === "reachable" && "lastSyncAt" in host ? { ...host, lastSyncAt: null } : value;
};
const same = (a: unknown, b: unknown) => a === b || JSON.stringify([a], withoutSyncTime) === JSON.stringify([b], withoutSyncTime);

/** Unveränderte Teile behalten ihre Identität, damit ein Abruf ohne Neuigkeit nichts neu zeichnet. */
function keep<T>(prev: T, next: T): T {
  if (prev === next) return prev;
  if (!Array.isArray(prev) || !Array.isArray(next)) return same(prev, next) ? prev : next;
  const shared = next.map((item, i) => (i < prev.length && same(prev[i], item) ? prev[i] : item));
  return shared.length === prev.length && shared.every((item, i) => item === prev[i]) ? prev : (shared as T);
}

export function publishHubStatus(next: Partial<HubStatus>): void {
  const merged: HubStatus = { ...hub };
  let changed = false;
  const take = <K extends keyof HubStatus>(key: K): void => {
    const value = next[key];
    if (key === "connected" || value === undefined) return;
    merged[key] = keep<HubStatus[K]>(hub[key], value);
    // Die Zeit des letzten Abrufs allein ist kein Anlass zum Zeichnen; sie steht erst bei einer Trennung sichtbar da.
    if (merged[key] !== hub[key] && (key !== "lastOkAt" || !hub.connected)) changed = true;
  };
  for (const key of KEYS) take(key);
  merged.connected = merged.connection === "connected";
  hub = merged;
  // EPIC-P43 T43.2 (K10): ohne Verbindung halten Atmen und Schimmer an (36-motion.css).
  if (typeof document !== "undefined") document.documentElement.dataset.conn = hub.connected ? "on" : "off";
  if (changed) subscribers.forEach((fn) => fn());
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

/** Re-renders at most once per `everyMs` however often the poll publishes; 0 follows every change at once. */
export function useHubStatus(everyMs = 1000): HubStatus {
  const [snapshot, setSnapshot] = useState(hub);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const flush = () => {
      timer = null;
      setSnapshot(hub);
    };
    const onChange = () => {
      if (everyMs === 0) flush();
      else if (timer === null) timer = setTimeout(flush, everyMs);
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

/** Name dieses Hubs, wie ihn die Flotte zeigt; leer, solange sie nicht geladen ist. */
export function hostLabel(hosts: readonly FleetHost[]): string {
  const self = hosts.find((h) => h.self);
  return self?.label ?? self?.hostId ?? "";
}
