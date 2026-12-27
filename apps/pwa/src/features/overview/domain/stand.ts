import { STAND_GROUPS, type PullRequestState, type SessionStand, type WorkState } from "@ancientvoid/contracts";

/**
 * EPIC-P123 T123.5 / ADR-0165: Sicht auf das Etikett einer Session. Das Etikett leitet der Hub ab
 * (`deriveSessionStand`); hier wird nur geformt — welche Fakten die Zeile unter dem Etikett nennt
 * und wie die Projektansicht nach Gruppen zählt und sortiert.
 */

/** Was diese Datei von einer Session liest. */
export interface StandSession {
  project: string;
  title?: string | null;
  stand?: SessionStand;
  workState?: WorkState;
  pullRequest?: PullRequestState;
}

/** Ein Fakt der Zeile unter dem Etikett; den Text liefert der Katalog der Oberfläche. */
export type StandFact =
  | { kind: "changed"; count: number; truncated: boolean }
  | { kind: "ahead"; count: number }
  | { kind: "pr"; number: number; ci: "pending" | "green" | "red" | null }
  | { kind: "stale"; source: "git" | "forge"; error: string };

/** Zahlen nur aus gemessenen Werten: Unbekannt bleibt unsichtbar, nie 0 („unbekannt bleibt unbekannt“). */
export function standFacts(session: Pick<StandSession, "stand" | "workState" | "pullRequest">): StandFact[] {
  const facts: StandFact[] = [];
  const work = session.workState;
  const pr = session.pullRequest;
  if (work?.outcome === "measured") {
    if ((work.changedFiles ?? 0) > 0) facts.push({ kind: "changed", count: work.changedFiles ?? 0, truncated: work.changedTruncated });
    if ((work.ahead ?? 0) > 0) facts.push({ kind: "ahead", count: work.ahead ?? 0 });
  }
  if (pr?.number != null) facts.push({ kind: "pr", number: pr.number, ci: pr.ci });
  const source = session.stand?.source;
  if (source === "git" && work?.staleError) facts.push({ kind: "stale", source, error: work.staleError });
  if (source === "forge" && pr?.error) facts.push({ kind: "stale", source, error: pr.error });
  return facts;
}

/** Der offene PR ist das Thema der Session; sein Titel ist reiner Text. */
export function sessionTopic(session: Pick<StandSession, "pullRequest">): string | null {
  return session.pullRequest?.outcome === "open" ? session.pullRequest.title : null;
}

/** Rang der Gruppe: Blockiert, Läuft, Unfertig, Fertig, Still. Ohne Etikett zählt eine Session wie „still“. */
export function groupRank(stand: SessionStand | undefined): number {
  const rank = stand ? STAND_GROUPS.indexOf(stand.group) : -1;
  return rank === -1 ? STAND_GROUPS.length : rank;
}

/** Die Gruppen, die die Projektansicht zählt; „bereit“ und „unbekannt“ (Still) werden nicht gezählt. */
export type StandCounts = Record<Exclude<SessionStand["group"], "idle">, number>;

export function standCounts(sessions: readonly Pick<StandSession, "stand">[]): StandCounts {
  const counts: StandCounts = { blocked: 0, running: 0, unfinished: 0, done: 0 };
  for (const s of sessions) {
    if (s.stand && s.stand.group !== "idle") counts[s.stand.group] += 1;
  }
  return counts;
}

/** Höchste Gruppe einer Projektkarte — nach ihr sortiert die Projektansicht. */
export function projectRank(sessions: readonly Pick<StandSession, "stand">[]): number {
  return sessions.reduce((rank: number, s) => Math.min(rank, groupRank(s.stand)), STAND_GROUPS.length as number);
}

/** Titel der blockierten Sessions, höchstens `limit`; darüber zählt die Zahl. */
export function blockedTitles(sessions: readonly Pick<StandSession, "stand" | "title" | "project">[], limit = 3): { titles: string[]; more: number } {
  const blocked = sessions.filter((s) => s.stand?.group === "blocked");
  return { titles: blocked.slice(0, limit).map((s) => s.title ?? s.project), more: Math.max(0, blocked.length - limit) };
}
