import type { Swarm } from "@ancientvoid/contracts";

/** Eingabe der Statusregel (Port `display`, Regel bei session): ein Session-Status plus die zwei Gerätebeobachtungen. */
export interface SwarmDisplayInput {
  status: string;
  question?: boolean;
  unseen?: boolean;
}

/** Swarm-/Task-Status auf den P43-Anzeigezustand heben (Contract bleibt roh in data-status). */
export function swarmDisplay(status: string): SwarmDisplayInput {
  switch (status) {
    case "planning":
    case "running":
    case "ready":
      return { status: "working" };
    case "awaiting_gate":
      return { status: "waiting_approval", question: true };
    case "done":
      return { status: "idle", unseen: true };
    case "failed":
    case "unknown":
      return { status: "error" };
    case "cancelled":
      return { status: "stopped" };
    // pending: ruhig warten
    default:
      return { status: "parked" };
  }
}

const STATUS_LABEL: Record<string, string> = {
  planning: "plant",
  running: "läuft",
  awaiting_gate: "Rückfrage offen",
  done: "fertig",
  failed: "fehlgeschlagen",
  cancelled: "abgebrochen",
  pending: "wartet",
  ready: "bereit",
  active: "aktiv",
  stale: "veraltet",
  unknown: "unklar",
};

export function label(status: string): string {
  return STATUS_LABEL[status] ?? status;
}

/** Tonalitätskante der Task-Karte (P43: Farbe nie alleiniges Signal). */
export function taskTone(status: string): "working" | "ok" | "err" | "waiting" | "quiet" {
  switch (status) {
    case "running":
    case "ready":
      return "working";
    case "done":
      return "ok";
    case "failed":
    case "unknown":
      return "err";
    case "awaiting_gate":
      return "waiting";
    default:
      return "quiet";
  }
}

export const swarmEnded = (s: Swarm): boolean =>
  s.status === "done" || s.status === "failed" || s.status === "cancelled";

/** Phase der Phasen-Schiene Plan → Arbeit → Prüfung → Lieferung; failed/cancelled sind Endzustände (EPIC-P103 §3.4). */
export type SwarmPhase = "plan" | "work" | "review" | "delivery" | "failed" | "cancelled";

/**
 * Phase nur aus `status`, `tasks` und `archived` ableiten — „Prüfung“ und „Lieferung“ sind kein Hub-Status.
 * Laufende Arbeit gewinnt gegen das Archiv (AC-P103-13); eine Rückfrage (`awaiting_gate`) gehört zur Phase,
 * in der sie entstand: ohne Tasks ist es die Plan-Rückfrage, sonst eine aus der Arbeit.
 */
export function swarmPhase(swarm: Pick<Swarm, "status" | "tasks" | "archived">): SwarmPhase {
  switch (swarm.status) {
    case "failed":
    case "cancelled":
      return swarm.status;
    case "planning":
      return "plan";
    case "running":
      return "work";
    case "awaiting_gate":
      return swarm.tasks.length === 0 ? "plan" : "work";
    case "done":
      return swarm.archived ? "delivery" : "review";
  }
}
