import type { SessionEvent } from "./session-event.ts";
import type { SessionRecord } from "./session-dto.ts";

/**
 * EPIC-P117 T117.15 (ADR-0155 §4 „Führung“): die Führung einer Session aus ihrem Verlauf.
 * Kopie der Faltung `foldLead` aus apps/hub/src/features/sessions/domain/session-links.ts
 * (EPIC-P117 T117.15) — Hub und PWA lesen dieselben Ereignisse; die Wahrheit bleibt das Journal.
 * Jedes Führungs-Ereignis nennt seinen Zielzustand selbst, ein Wechsel gilt auch ohne Vorstufe.
 * Ein frisch angelegtes Ziel trägt die Führung, der es gehört, und ist gesperrt, bis sie ankommt.
 * Eine Session ohne Führungs-Ereignis im geladenen Verlauf führt selbst: eine nicht führende
 * Session nimmt keine Prompts an, ihre Führungs-Ereignisse liegen also immer am Ende des Verlaufs.
 */
type LeadState = "leading" | "moving" | "locked" | "moved";

export interface LeadView {
  readonly state: LeadState;
  /** Wohin diese Session die Führung abgegeben hat (`session.lead_moved.to`); null = unbekannt. */
  readonly movedTo: string | null;
  /** Führungs-Ereignisse, die nicht lesbar sind (abgeschnitten, K5) — die Führung ist unklar. */
  readonly unreadable: number;
  /** Die Session gehört zu einer Kette: sie hat schon einmal geführt übergeben oder bekommen. */
  readonly linked: boolean;
  /**
   * EPIC-P119 T119.5: die Session führt im Sinne von ADR-0155 — sie wurde mit Führung geboren oder hat
   * Führungs-Ereignisse. Eine einfache Übergabe (`handoverFrom`) verknüpft, ist aber keine Führung;
   * das Banner „Führung“ gehört nur zu einer Kette.
   */
  readonly chain: boolean;
}

const NEXT: Record<string, LeadState> = {
  "session.lead_moving": "moving",
  "session.lead_moved": "moved",
  "session.lead_arrived": "leading",
  "session.lead_move_failed": "leading",
  "session.lead_reclaimed": "leading",
};

export function leadOf(events: readonly SessionEvent[], record: Pick<SessionRecord, "handoverFrom">): LeadView {
  let state: LeadState = "leading";
  let movedTo: string | null = null;
  let unreadable = 0;
  let linked = record.handoverFrom != null;
  let chain = false;
  for (const event of events) {
    if (event.type !== "system") continue;
    const kind = event.payload.kind;
    if (typeof kind !== "string") continue;
    if (kind === "session.created") {
      if (event.payload.lead != null) {
        state = "locked";
        linked = true;
        chain = true;
      }
      continue;
    }
    if (!kind.startsWith("session.lead_")) continue;
    chain = true;
    if (event.payload.truncated === true) {
      unreadable += 1;
      continue;
    }
    const next = NEXT[kind];
    if (next === undefined) {
      unreadable += 1;
      continue;
    }
    state = next;
    linked = true;
    if (next === "moved") movedTo = typeof event.payload.to === "string" ? event.payload.to : null;
  }
  return { state, movedTo, unreadable, linked, chain };
}

/**
 * EPIC-P117 T117.21 (ADR-0155 §5): die Hub-Zeit des jüngsten bekannten Ereignisses — offline der Zeitstempel des
 * gezeigten Stands (K10). Sie gehört zum Stand, nicht zur Uhr des Geräts, und steht ohne Verbindung still.
 */
export function lastKnownAt(events: readonly Pick<SessionEvent, "ts">[]): string | null {
  const ts = events.at(-1)?.ts;
  return typeof ts === "string" && Number.isFinite(Date.parse(ts)) ? ts : null;
}

/** Die Kette einer Session: alles, was über `handoverFrom` mit ihr verbunden ist, in beide Richtungen (ADR-0155 §4). */
export function leadChain(sourceId: string, all: readonly Pick<SessionRecord, "id" | "handoverFrom">[]): Set<string> {
  const chain = new Set([sourceId]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const record of all) {
      if (chain.has(record.id)) continue;
      if ((record.handoverFrom != null && chain.has(record.handoverFrom)) || all.some((other) => other.handoverFrom === record.id && chain.has(other.id))) {
        chain.add(record.id);
        grew = true;
      }
    }
  }
  return chain;
}

/** Ruht die Session — kein laufender Zug? Nur dann darf die Führung wechseln (der Hub prüft es noch einmal). */
export function leadQuiet(status: string): boolean {
  return status !== "starting" && status !== "working" && status !== "waiting_approval" && status !== "stopping";
}
