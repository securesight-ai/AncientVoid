import { z } from "zod";
import { EXTERNAL_ACTIVITY_TTL_MS } from "./activity.ts";

/**
 * EPIC-P100 / ADR-0157: Nebenstatus einer Session — zusätzliche Signale neben dem Hauptstatus
 * („bereit“ bleibt wahr). Reine Projektion aus Activity-Register, Kind-Sessions und Automationen; nichts
 * davon wird gespeichert (K7: aus JSONL/Registern rekonstruierbar).
 * EPIC-P123 / ADR-0161: jede Geschichte trägt ihre Herkunft, und beendete Läufe bleiben bis zum nächsten
 * Begin stehen (Ergebnis und Dauer) — ebenfalls nur gefaltet, nie gespeichert.
 */
export const SIDE_STATUS_KINDS = ["background", "subagents", "cron"] as const;
export const SideStatusKind = z.enum(SIDE_STATUS_KINDS);
export type SideStatusKind = z.infer<typeof SideStatusKind>;

/** Wer die Arbeit gemeldet hat: der Harness (Adapter-Strom, Kind-Session, Automation) oder der Agent selbst (`hubctl activity`, ADR-0074 zweiter Meldeweg). */
export const SIDE_STATUS_ORIGINS = ["harness", "agent"] as const;
export const SideStatusOrigin = z.enum(SIDE_STATUS_ORIGINS);
export type SideStatusOrigin = z.infer<typeof SideStatusOrigin>;

export const SideStatusStory = z
  .object({
    kind: SideStatusKind,
    id: z.string().min(1).max(200),
    label: z.string().max(200),
    origin: SideStatusOrigin.default("harness"),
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

/** ADR-0161: ein Ende bleibt so lange sichtbar, bis ein neuer Lauf beginnt — mehr als fünf trägt die Listenzeile nicht (K5). */
export const SIDE_STATUS_ENDED_MAX = 5;

/** Ein beendeter Lauf mit Ergebnis (`code` 0 = Erfolg, sonst Fehler) und Dauer (Start bis Ende). */
export const SideStatusEndedStory = z
  .object({
    id: z.string().min(1).max(200),
    kind: SideStatusKind,
    label: z.string().max(200),
    startedAt: z.string().min(1),
    endedAt: z.string().min(1),
    code: z.number().int(),
  })
  .strict();
export type SideStatusEndedStory = z.infer<typeof SideStatusEndedStory>;

export const SideStatus = z
  .object({
    /** Aktive Arten, nach Priorität: background > subagents > cron. Alle aktiven bleiben, nicht nur die höchste. */
    kinds: z.array(SideStatusKind).max(3),
    stories: z.array(SideStatusStory).max(200),
    /** Beendete Läufe (ADR-0161), neuester zuerst; ein neuer Begin leert die Liste. */
    ended: z.array(SideStatusEndedStory).max(SIDE_STATUS_ENDED_MAX).default([]),
  })
  .strict();
export type SideStatus = z.infer<typeof SideStatus>;

/** Art des Nebenstatus zu einer Register-Art: nur `agent` ist ein Subagent, alles andere läuft im Hintergrund. */
export function sideKindOf(kind: string | undefined): SideStatusKind {
  return kind === "agent" ? "subagents" : "background";
}

/** Kein Nebenlauf: die Zug-eigene Werkzeugarbeit des Providers (Werkzeug-Ids, `tool` ohne externe Quelle). */
export function isSideStatusActivity(a: { id: string; kind?: string; source: string }): boolean {
  return !a.id.startsWith("tool:") && !(a.kind === "tool" && a.source !== "external");
}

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
  /** Beendete Läufe aus dem Register (ADR-0161) — in Reihenfolge ihres Endes. */
  ended?: readonly SideStatusEndedStory[];
}): SideStatus {
  const stories: SideStatusStory[] = [];
  const story = (s: Partial<SideStatusStory> & Pick<SideStatusStory, "kind" | "id" | "label">): void => {
    stories.push({ since: null, next: null, running: false, unknownKind: null, origin: "harness", ...s });
  };
  for (const a of input.activities) {
    if (!isSideStatusActivity(a)) continue;
    if (expired(a, input.now)) continue;
    const run = { id: a.id, label: a.label || a.id, since: a.startedAt, origin: a.source === "external" ? ("agent" as const) : ("harness" as const) };
    if (a.kind === "agent" || a.kind === "job" || a.kind === "tool" || a.kind === undefined) story({ ...run, kind: sideKindOf(a.kind) });
    else story({ ...run, kind: sideKindOf(a.kind), unknownKind: a.kind.slice(0, 60) });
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
  // Das Register reiht chronologisch (ältestes Ende zuerst); bei gleichem Zeitpunkt steht der jüngste zuletzt und damit vorn.
  const ended = [...(input.ended ?? [])].reverse().sort((x, y) => y.endedAt.localeCompare(x.endedAt)).slice(0, SIDE_STATUS_ENDED_MAX);
  return { kinds: SIDE_STATUS_KINDS.filter((k) => stories.some((s) => s.kind === k)), stories, ended };
}
