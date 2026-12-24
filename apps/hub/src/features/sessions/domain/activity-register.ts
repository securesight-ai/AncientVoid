import {
  isSideStatusActivity,
  sideKindOf,
  SIDE_STATUS_ENDED_MAX,
  type NormalizedEvent,
  type SessionActivity,
  type SideStatusEndedStory,
} from "@ancientvoid/contracts";
import type { LiveSession } from "./session-state.ts";

/**
 * Das Aktivitätsregister einer Session (ADR-0074): die offene Arbeit und — ADR-0161 — die beendeten
 * Nebenläufe mit Ergebnis und Dauer, die bis zum nächsten Begin stehen bleiben (AC-P123-14).
 * Im Lauf und beim Zurückfalten aus dem Journal gelten dieselben beiden Regeln (`beginActivity`, `closeActivity`).
 */
export type ActivityRegister = Pick<LiveSession, "activities" | "endedActivities">;

interface ActivityEvent {
  kind?: string;
  id?: string;
  source?: string;
  activityKind?: string;
  label?: string;
  startedAt?: string;
  code?: number;
  endedAt?: string;
}

export interface ClosedActivity {
  entry: SessionActivity;
  /** Für das Ereignis `session.activity_end` — derselbe Zeitpunkt, den das Journal nach einem Neustart zurückfaltet. */
  endedAt: string;
  /** Nur ein Nebenlauf hinterlässt eine Ende-Geschichte; Werkzeugarbeit des Zuges nicht. */
  story: SideStatusEndedStory | null;
}

/** Eine Arbeit beginnt — ein Nebenlauf verbraucht die beendeten Läufe („bis ein neuer beginnt“). */
export function beginActivity(register: ActivityRegister, entry: SessionActivity): void {
  register.activities.set(entry.id, entry);
  if (isSideStatusActivity(entry)) register.endedActivities = [];
}

/** Eine Arbeit endet — Art, Name und Start kommen vom Begin, Ergebnis und Zeitpunkt vom Ende.
 * Eine unbekannte Id (spätes Ende einer alten Generation) bleibt ignoriert (ADR-0074). */
export function closeActivity(register: ActivityRegister, id: string, code: number, endedAt: string): ClosedActivity | undefined {
  const entry = register.activities.get(id);
  if (!entry) return undefined;
  register.activities.delete(id);
  if (!isSideStatusActivity(entry)) return { entry, endedAt, story: null };
  const story: SideStatusEndedStory = { id: entry.id, kind: sideKindOf(entry.kind), label: entry.label.slice(0, 200), startedAt: entry.startedAt, endedAt, code };
  register.endedActivities = [...(register.endedActivities ?? []), story].slice(-SIDE_STATUS_ENDED_MAX);
  return { entry, endedAt, story };
}

/** ADR-0074 (BUG-0155): offene Aktivitäten aus dem JSONL falten — jedes
 * `session.activity_begin` ohne passendes `session.activity_end` ist offen.
 * Verspätete `end`s alter Generationen treffen ihre eigene Id und streuen nicht.
 * ADR-0161 (K7): die Ende-Geschichten seit dem letzten Begin kommen mit zurück — nach einem Neustart steht dasselbe. */
export function foldActivityRegister(events: readonly NormalizedEvent[]): ActivityRegister {
  const register: ActivityRegister = { activities: new Map() };
  for (const e of events) {
    const p = e.payload as ActivityEvent;
    if (p?.kind === "session.activity_begin" && typeof p.id === "string") {
      beginActivity(register, {
        id: p.id,
        ...(typeof p.activityKind === "string" ? { kind: p.activityKind } : {}),
        source: typeof p.source === "string" ? p.source : "external",
        label: typeof p.label === "string" ? p.label : "",
        startedAt: typeof p.startedAt === "string" ? p.startedAt : new Date(e.ts).toISOString(),
      });
    } else if (p?.kind === "session.activity_end" && typeof p.id === "string") {
      // Journale von vor ADR-0161 tragen den Zeitpunkt nur am Ereignis.
      closeActivity(register, p.id, typeof p.code === "number" ? p.code : 0, typeof p.endedAt === "string" ? p.endedAt : new Date(e.ts).toISOString());
    }
  }
  return register;
}

export function foldActivities(events: readonly NormalizedEvent[]): Map<string, SessionActivity> {
  return foldActivityRegister(events).activities;
}

export function foldEndedActivities(events: readonly NormalizedEvent[]): readonly SideStatusEndedStory[] {
  return foldActivityRegister(events).endedActivities ?? [];
}
