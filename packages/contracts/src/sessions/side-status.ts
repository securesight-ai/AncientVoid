import { z } from "zod";
import { EXTERNAL_ACTIVITY_TTL_MS } from "./activity.ts";

/**
 * EPIC-P100 / ADR-0157: Nebenstatus einer Session — zusätzliche Signale neben dem Hauptstatus
 * („bereit“ bleibt wahr). Reine Projektion aus Activity-Register, Kind-Sessions und Automationen; nichts
 * davon wird gespeichert (K7: aus JSONL/Registern rekonstruierbar).
 */
export const SIDE_STATUS_KINDS = ["background", "subagents", "cron"] as const;
export const SideStatusKind = z.enum(SIDE_STATUS_KINDS);
export type SideStatusKind = z.infer<typeof SideStatusKind>;

export const SideStatusStory = z
  .object({
    kind: SideStatusKind,
    id: z.string().min(1).max(200),
    label: z.string().max(200),
    /** Seit wann es läuft (laufende Arbeit) — ISO. */
    since: z.string().nullable().default(null),
    /** Nächster Termin (Cron) — ISO. */
    next: z.string().nullable().default(null),
    /** Cron läuft gerade (statt nur geplant zu sein). */
    running: z.boolean().default(false),
    /** Unbekannte Art im Register: sichtbar, nie still verworfen (fail loud). */
    unknownKind: z.string().max(60).nullable().default(null),
  })
  .strict();
export type SideStatusStory = z.infer<typeof SideStatusStory>;

export const SideStatus = z
  .object({
    /** Aktive Arten, nach Priorität: background > subagents > cron. Alle aktiven bleiben, nicht nur die höchste. */
    kinds: z.array(SideStatusKind).max(3),
    stories: z.array(SideStatusStory).max(200),
  })
  .strict();
export type SideStatus = z.infer<typeof SideStatus>;

export interface SideStatusActivity {
  id: string;
  kind?: string;
  source: string;
  label: string;
  startedAt: string;
  lastSeenAt?: string;
}
export interface SideStatusChild {
  id: string;
  title: string;
  status: string;
  startedAt: string;
}
export interface SideStatusAutomation {
  id: string;
  name: string;
  nextRunAt: string | null;
  running: boolean;
  /** Bezug zu dieser Session bzw. ihrem Projekt; `null`: kein klarer Bezug → wird nicht angezeigt (PM100-5). */
  scope: "session" | "project" | null;
}

const CHILD_ACTIVE = new Set(["working", "waiting_approval", "starting"]);

/** Abgelaufen = ohne Lebenszeichen länger als die Frist (ADR-0074/0076; `now` in ms). Provider-Aktivitäten laufen mit ihrem Zug. */
const expired = (a: SideStatusActivity, now: number): boolean =>
  a.source === "external" && now - Date.parse(a.lastSeenAt ?? a.startedAt) > EXTERNAL_ACTIVITY_TTL_MS;

export function deriveSideStatus(input: {
  now: number;
  activities: readonly SideStatusActivity[];
  children: readonly SideStatusChild[];
  automations: readonly SideStatusAutomation[];
}): SideStatus {
  const stories: SideStatusStory[] = [];
  const story = (s: Partial<SideStatusStory> & Pick<SideStatusStory, "kind" | "id" | "label">): void => {
    stories.push({ since: null, next: null, running: false, unknownKind: null, ...s });
  };
  for (const a of input.activities) {
    // Zug-eigene Werkzeug-Aktivitäten des Providers sind kein Nebenlauf.
    if (a.id.startsWith("tool:") || (a.kind === "tool" && a.source !== "external")) continue;
    if (expired(a, input.now)) continue;
    if (a.kind === "agent") story({ kind: "subagents", id: a.id, label: a.label || a.id, since: a.startedAt });
    else if (a.kind === "job" || a.kind === "tool" || a.kind === undefined) story({ kind: "background", id: a.id, label: a.label || a.id, since: a.startedAt });
    else story({ kind: "background", id: a.id, label: a.label || a.id, since: a.startedAt, unknownKind: a.kind.slice(0, 60) });
  }
  for (const c of input.children) {
    if (CHILD_ACTIVE.has(c.status)) story({ kind: "subagents", id: `session:${c.id}`, label: c.title || c.id, since: c.startedAt });
  }
  for (const m of input.automations) {
    if (m.scope === null) continue;
    const planned = m.nextRunAt !== null && Date.parse(m.nextRunAt) > input.now;
    if (m.running || planned) story({ kind: "cron", id: `automation:${m.id}`, label: m.name, next: m.nextRunAt, running: m.running });
  }
  const order = (k: SideStatusKind) => SIDE_STATUS_KINDS.indexOf(k);
  stories.sort((x, y) => order(x.kind) - order(y.kind) || (x.since ?? x.next ?? "").localeCompare(y.since ?? y.next ?? "") || x.id.localeCompare(y.id));
  return { kinds: SIDE_STATUS_KINDS.filter((k) => stories.some((s) => s.kind === k)), stories };
}
