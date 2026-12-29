/**
 * Der Zustand im Kopf eines Gesprächs: ein Zeichen für das, was früher Punkt, Marken, Balken und Knöpfe einzeln sagten
 * (docs/mockups/2026-12-29_sessionkopf). `quiet` ist fertig und schon eine Weile her.
 */
export type HeadState = "working" | "asks" | "paused" | "done" | "quiet" | "error";

/** So lange trägt ein fertiger Zug das deutliche Häkchen, danach wird es still. */
const FRESH_MS = 10 * 60_000;

export interface HeadStateInput {
  status: string;
  /** Zeit der letzten Regung; null, wenn keine bekannt ist. */
  since: string | null;
  /** Punkte der To-do-Liste, die noch nicht erledigt sind. */
  open: number;
  /** Der letzte Zug endete mit einem Fehler des Anbieters. */
  failed?: boolean;
  now?: number;
}

export function headState({ status, since, open, failed = false, now = Date.now() }: HeadStateInput): HeadState {
  if (failed && status === "idle") return "error";
  switch (status) {
    case "starting":
    case "working":
    case "stopping":
      return "working";
    case "waiting_approval":
      return "asks";
    case "parked":
      return "paused";
    case "idle":
      return open === 0 && since !== null && now - Date.parse(since) < FRESH_MS ? "done" : "quiet";
    case "stopped":
      return "quiet";
    default:
      return "error";
  }
}

/** Kontext und Kontingent melden sich erst, wenn sie knapp werden: ab 70 % Kontext, ab 90 % verbrauchtem Kontingent. */
const CONTEXT_TIGHT = 70;

export function contextTight(fill: number | null, windowTokens: number | null): number | null {
  if (fill === null || windowTokens === null || windowTokens <= 0) return null;
  const pct = Math.min(100, Math.round((fill / windowTokens) * 100));
  return pct >= CONTEXT_TIGHT ? pct : null;
}

/** Die letzte Regung als Satz im Kopf: ohne Vorsilben, und nie die eigene Frage. */
export function liveActivity(activity: { text: string; type: string } | null | undefined): string | null {
  if (!activity || activity.type === "user") return null;
  return activity.text.replace(/^Werkzeug: /, "").trim() || null;
}
