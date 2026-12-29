/**
 * EPIC-P132 §2/M4: wann die Zeile auf der Projektkarte erscheint und was sie zeigt — nur drei Zahlen, nie offene oder
 * laufende Punkte (die gehören der To-do-Liste, PM132-5).
 */
import type { ProjectMemoryView } from "@ancientvoid/contracts";

export interface LineFacts {
  decisions: number;
  checked: number;
  statusAt: string | null;
  /** Stand fehlt oder ist älter als die neueste Akte: der Punkt färbt um. */
  stale: boolean;
}

/** `seen`: zuletzt angesehen auf diesem Gerät. Nichts Neues oder ausgeschaltet: keine Zeile (AC-P132-6). */
export function lineFacts(view: ProjectMemoryView, seen: string | null, off: boolean): LineFacts | null {
  if (off || view.newestAt === null) return null;
  if (seen !== null && view.newestAt <= seen) return null;
  return {
    decisions: view.counts.decisions,
    checked: view.counts.checked,
    statusAt: view.status.at,
    stale: view.gaps.some((gap) => gap.kind === "status_stale" || gap.kind === "no_status"),
  };
}

export type Age = { unit: "now" } | { unit: "min" | "h" | "d"; n: number };

/** Alter in groben Stufen; Kopie der Regel aus overview/domain/ago.ts (Features importieren sich nicht gegenseitig). */
export function ageOf(iso: string, now: number): Age {
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 60) return { unit: "now" };
  if (s < 3600) return { unit: "min", n: Math.round(s / 60) };
  if (s < 86_400) return { unit: "h", n: Math.round(s / 3600) };
  return { unit: "d", n: Math.round(s / 86_400) };
}
