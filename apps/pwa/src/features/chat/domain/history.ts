/**
 * Chat-Fassade WP3 — der Verlauf.
 *
 * Die Schublade zeigt die Sitzungen **dieses Chat-Arbeitsplatzes** (Projekt aus dem
 * Hub-Profil). Sitzungen werden hier nie gelöscht und nie ausgeblendet: „Neuer Chat“ ist nur
 * eine neue Route, und in der klassischen Oberfläche bleibt dieselbe Sitzung sichtbar.
 */

/** Die Sitzungsform, wie die Liste sie liefert (nur die gebrauchten Felder). */
export interface ChatSessionLike {
  id: string;
  title?: string | null;
  project: string;
  adapter?: string | null;
  status: string;
  updatedAt: string;
  /** Die letzte Aktivität, die ein Mensch so nennen würde (`lastActivity.at` des Hubs, EPIC-P15 T15.6). */
  activityAt?: string;
  createdAt?: string;
  archived?: boolean;
  done?: boolean;
}

export interface ChatHistoryRow {
  id: string;
  title: string;
  status: string;
  /**
   * Wann zuletzt etwas geschah: `lastActivity.at`, sonst `updatedAt`. Nicht `updatedAt` allein — das setzt der Hub bei
   * jedem Systemereignis neu, auch beim Wiederanlauf; nach einem Neustart stünden sonst alle Gespräche gleich (P0080).
   */
  activityAt: string;
  createdAt: string;
}

/**
 * Wie der Verlauf steht (P0079): „geaendert“ = zuletzt geändert oben (Standard) — ein Gespräch, in das
 * jemand fragt, rückt nach oben; „angelegt“ = neuestes Gespräch oben, die Reihenfolge springt nicht.
 */
export type ChatSortierung = "geaendert" | "angelegt";
export function isChatSortierung(value: unknown): value is ChatSortierung {
  return value === "geaendert" || value === "angelegt";
}

/** Die Zeilen in der gewählten Reihenfolge, neueste zuerst; gleiche Zeit behält die Ausgangsfolge. */
export function sortiereVerlauf(rows: readonly ChatHistoryRow[], sortierung: ChatSortierung): ChatHistoryRow[] {
  const zeit = (row: ChatHistoryRow): string => (sortierung === "angelegt" ? row.createdAt : row.activityAt);
  return [...rows].sort((a, b) => (zeit(a) < zeit(b) ? 1 : zeit(a) > zeit(b) ? -1 : 0));
}

/** Der Filter, der eine Sitzung zum Chat dieses Arbeitsplatzes macht: das Projekt, nicht das Harness (ADR-0180). */
export interface ChatScope {
  project: string;
}

/** Titel einer Sitzung — ohne erfundenes Thema. */
export function titleOf(session: ChatSessionLike): string {
  const title = session.title?.trim() ?? "";
  if (title !== "") return title.length > 80 ? `${title.slice(0, 79)}…` : title;
  return session.id.slice(0, 8);
}

/**
 * Die Sitzungen des Chat-Arbeitsplatzes, neueste zuerst; archived bleibt draußen.
 *
 * Ohne Scope (kein Profil) gibt es keinen Verlauf — die Fläche zeigt dann nichts, statt
 * irgendwelche Hub-Sitzungen als Chats auszugeben.
 */
export function historyRows(sessions: readonly ChatSessionLike[], scope: ChatScope | null): ChatHistoryRow[] {
  return Auswahl(sessions, scope, false);
}

/**
 * Die abgelegten Gespräche desselben Arbeitsplatzes.
 *
 * Abgelegtes war vorher unsichtbar — niemand konnte es löschen. Es steht jetzt eigens da:
 * nicht zwischen den laufenden, aber erreichbar.
 */
export function archivRows(sessions: readonly ChatSessionLike[], scope: ChatScope | null): ChatHistoryRow[] {
  return Auswahl(sessions, scope, true);
}

function Auswahl(sessions: readonly ChatSessionLike[], scope: ChatScope | null, abgelegt: boolean): ChatHistoryRow[] {
  if (!scope) return [];
  return sessions
    .filter((session) => (session.archived === true) === abgelegt)
    .filter((session) => session.project === scope.project)
    .map((session) => ({
      id: session.id,
      title: titleOf(session),
      status: session.status,
      activityAt: session.activityAt ?? session.updatedAt,
      createdAt: session.createdAt ?? session.updatedAt,
    }))
    .sort((a, b) => (a.activityAt < b.activityAt ? 1 : a.activityAt > b.activityAt ? -1 : 0));
}
