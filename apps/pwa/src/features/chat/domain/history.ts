/**
 * Chat-Fassade WP3 — der Verlauf.
 *
 * Die Schublade zeigt die Sitzungen **dieses Chat-Arbeitsplatzes** (Adapter + Projekt aus dem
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
  createdAt?: string;
  archived?: boolean;
  done?: boolean;
}

export interface ChatHistoryRow {
  id: string;
  title: string;
  status: string;
  updatedAt: string;
}

/** Der Filter, der eine Sitzung zum Chat dieses Arbeitsplatzes macht. */
export interface ChatScope {
  adapter: string;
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
  if (!scope) return [];
  return sessions
    .filter((session) => session.archived !== true)
    .filter((session) => session.project === scope.project && (session.adapter ?? "") === scope.adapter)
    .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0))
    .map((session) => ({
      id: session.id,
      title: titleOf(session),
      status: session.status,
      updatedAt: session.updatedAt,
    }));
}
