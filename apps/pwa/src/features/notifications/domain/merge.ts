import { APPROVAL_KINDS, MAIN_SYNC_ACTION_KINDS } from "./urgency.ts";
import type { HubNotification } from "./types.ts";

/** A notification with the host it came from (null = this hub). */
export type FleetNotification = HubNotification & { hostId: string | null; key: string; actionBusy?: boolean };

export interface NotificationPageResult<T> {
  /** Meldungen, die den Toast-/Sound-Pfad gehen (leer bei erster Ladung). */
  added: T[];
  /** Neuer Bestand der Glocke: neu dazu, dedupliziert, neueste zuerst, maximal 100. */
  next: T[];
}

/**
 * BUG-0222: eine Poll-Antwort in den Bestand einarbeiten. `known` ist der
 * zuletzt gesehene Cursor des Hosts — Meldungen mit `id <= known` sind bereits
 * angekommen (Spätantwort eines überlappenden Polls) und werden weder
 * gelistet noch angemeldet; der Bestand hält jeden `key` genau einmal.
 */
export function applyNotificationPage<T extends FleetNotification>(prev: readonly T[], page: readonly T[], known: number | null): NotificationPageResult<T> {
  const fresh = page.filter((n) => known === null || n.id > known);
  // Jede neue ID bleibt im Bestand, auch wenn Ton und Toast pausieren.
  const recent = new Map([...prev].reverse().map(n => [groupKey(n), Date.parse(n.createdAt)]));
  const added = known === null ? [] : groupNotifications(fresh).map(group => group[0]!).filter(n => {
    const last = recent.get(groupKey(n));
    return last === undefined || Date.parse(n.createdAt) - last >= 2 * 60 * 60 * 1000;
  });
  const seen = new Set<string>();
  const merged: T[] = [];
  for (const n of [...fresh, ...prev]) {
    if (seen.has(n.key)) continue;
    seen.add(n.key);
    merged.push(n);
  }
  merged.sort((x, y) => (x.createdAt < y.createdAt ? 1 : -1));
  return { added, next: merged.slice(0, 100) };
}

// Freigaben, einzelne Zugabschlüsse und andere Aktionen sind eigene Vorgänge.
function groupKey(n: FleetNotification): string {
  if (n.action || APPROVAL_KINDS.has(n.kind) || MAIN_SYNC_ACTION_KINDS.has(n.kind) ||
      n.kind === "netz.pakete" || n.kind.startsWith("access.") ||
      (n.level !== "error" && n.level !== "warning")) return n.key;
  return JSON.stringify([n.hostId, n.sessionId, n.kind, n.level, n.title, n.detail]);
}

/** Wie die Hub-Seite absteigend sortiert, jüngste Meldung vertritt die Gruppe. */
export function groupNotifications<T extends FleetNotification>(items: readonly T[]): T[][] {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const key = groupKey(item);
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }
  return [...groups.values()];
}
