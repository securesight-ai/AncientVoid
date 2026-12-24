import { SIDE_STATUS_ENDED_MAX, SIDE_STATUS_KINDS, type SideStatus, type SideStatusOrigin, type SideStatusStory } from "@ancientvoid/contracts";

/**
 * EPIC-P123 T123.7: reine Regeln der Karten für Hintergrundläufe (ADR-0161) — Namen lesbar, Laufzeit als
 * Zahl mit Einheit, Herkunft an der Marke, Zusammenfassung mehrerer Sessions. Die PWA zeigt, sie rät nichts.
 */

/** Wie viele Namen eine Karte zeigt; der Rest steht als Zahl dahinter. */
export const SIDE_NAMES_SHOWN = 3;

/** Name eines Laufs lesbar: die erste Zeile, höchstens 60 Zeichen samt „…“. Der ganze Text gehört in den Tooltip. */
export function runName(label: string): string {
  const first = (label.split(/\r?\n/, 1)[0] ?? "").trim();
  return first.length > 60 ? `${first.slice(0, 59)}…` : first;
}

export interface RunSpan {
  n: number;
  unit: "seconds" | "minutes" | "hours" | "days";
}

/** Laufzeit als Zahl mit Einheit — das Wort liefert `overview.side_for_<unit>`. */
export function runSpan(ms: number): RunSpan {
  const s = Math.max(0, Math.floor(ms / 1000)) || 0;
  if (s < 60) return { n: s, unit: "seconds" };
  if (s < 3_600) return { n: Math.floor(s / 60), unit: "minutes" };
  if (s < 86_400) return { n: Math.floor(s / 3_600), unit: "hours" };
  return { n: Math.floor(s / 86_400), unit: "days" };
}

/** Herkunft an einer Marke: einheitlich — oder gemischt, wenn Agent und Harness beide Arbeit melden. */
export function originOf(stories: readonly Pick<SideStatusStory, "origin">[]): SideStatusOrigin | "mixed" {
  const agent = stories.some((s) => s.origin === "agent");
  const harness = stories.some((s) => s.origin !== "agent");
  return agent && harness ? "mixed" : agent ? "agent" : "harness";
}

/** Nebenstatus mehrerer Sessions für die Projekt- und Host-Karte: Arten mit allen Stories, beendete Läufe neuester zuerst. */
export function mergeSide(sides: readonly (SideStatus | undefined)[]): SideStatus | undefined {
  const stories = sides.flatMap((s) => s?.stories ?? []);
  const ended = sides.flatMap((s) => s?.ended ?? []);
  if (stories.length === 0 && ended.length === 0) return undefined;
  return {
    kinds: SIDE_STATUS_KINDS.filter((k) => stories.some((s) => s.kind === k)),
    stories,
    ended: [...ended].reverse().sort((x, y) => y.endedAt.localeCompare(x.endedAt)).slice(0, SIDE_STATUS_ENDED_MAX),
  };
}
