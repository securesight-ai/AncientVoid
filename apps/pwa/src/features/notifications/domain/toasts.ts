import { APPROVAL_KINDS, MAIN_SYNC_ACTION_KINDS } from "./urgency.ts";
import type { HubNotification } from "./types.ts";

/** Auto-Dismiss: Overlay-Toasts sollen kurz bleiben (Nutzerwunsch 2026-11-23).
 * Fehler etwas länger — oft Aktion nötig; Erfolg/Info kurz. */
export const TOAST_MS: Record<HubNotification["level"], number> = {
  error: 12_000,
  warning: 8_000,
  success: 4_000,
  info: 4_000,
};

export interface Toast {
  key: string;
  level: HubNotification["level"];
  /** Kind der Meldung (null bei lokalen Status-Toasts) — steuert die
   * Rückfrage-Färbung blau statt Level-gelb (Nutzerwunsch 2026-11-20). */
  kind: string | null;
  title: string;
  detail: string | null;
  sessionId: string | null;
  hostId: string | null;
}

/** Nutzerwunsch 2026-11-20: Rückfragen toasten blau — gleiche Kinds wie
 * questions-Sektion und action-Glow (Single Source urgency.ts). */
export function isQuestionKind(kind: string | null): boolean {
  return kind !== null && (APPROVAL_KINDS.has(kind) || MAIN_SYNC_ACTION_KINDS.has(kind));
}

/** T8.1: at most two toasts over the content — errors first; the rest
 * waits in the bell instead of covering the overview. */
export const TOASTS_SHOWN = 2;
const TOAST_RANK: Record<string, number> = { error: 0, warning: 1, info: 2, success: 3 };

export function visibleToasts<T extends { level: string }>(toasts: T[]): T[] {
  return [...toasts].sort((a, b) => (TOAST_RANK[a.level] ?? 9) - (TOAST_RANK[b.level] ?? 9)).slice(0, TOASTS_SHOWN);
}
