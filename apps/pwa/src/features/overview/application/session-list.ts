import type { OverviewSession } from "./ports.ts";

/** Overview hides archived runs. The Archiv chip shows only those. */
export function sessionsForOverview(sessions: readonly OverviewSession[], showArchived: boolean): OverviewSession[] {
  return sessions.filter((session) => (showArchived ? session.archived === true : session.archived !== true));
}

/** EPIC-P15 T15.6: when a session last did something a person would call activity. */
export function lastActivityAt(session: Pick<OverviewSession, "lastActivity" | "updatedAt">): string {
  return session.lastActivity?.at ?? session.updatedAt;
}

/** Newest activity first. */
export function compareByActivity(
  a: Pick<OverviewSession, "lastActivity" | "updatedAt">,
  b: Pick<OverviewSession, "lastActivity" | "updatedAt">,
): number {
  const x = lastActivityAt(a);
  const y = lastActivityAt(b);
  return x < y ? 1 : x > y ? -1 : 0;
}
