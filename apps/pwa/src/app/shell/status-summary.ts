import type { FleetHost, SessionRecord } from "../api.ts";
import { tApp } from "../i18n.ts";

/** Session counts for the status bar. Archived sessions are not "in the system" any more. */
export interface SessionCounts {
  working: number;
  waiting: number;
  error: number;
  idle: number;
}

export function countSessions(sessions: readonly SessionRecord[]): SessionCounts {
  const counts: SessionCounts = { working: 0, waiting: 0, error: 0, idle: 0 };
  for (const s of sessions) {
    if (s.archived) continue;
    if (s.status === "working" || s.status === "starting") counts.working += 1;
    else if (s.status === "waiting_approval") counts.waiting += 1;
    else if (s.status === "error") counts.error += 1;
    else if (s.status === "idle") counts.idle += 1;
  }
  return counts;
}

/** Fleet in one phrase: nothing but this hub reads as "lokal". */
export function fleetSummary(hosts: readonly FleetHost[]): { text: string; problem: boolean } {
  const remote = hosts.filter((h) => !h.self);
  if (remote.length === 0) return { text: tApp("shell.local_only"), problem: false };
  const bad = remote.filter((h) => h.state !== "reachable");
  return bad.length === 0 ? { text: tApp("shell.hosts_n", { "n": remote.length + 1 }), problem: false } : { text: tApp("shell.hosts_disturbed", { "bad": bad.length, "total": remote.length }), problem: true };
}
