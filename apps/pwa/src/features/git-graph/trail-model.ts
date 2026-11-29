import { ENTIRE_CHECKPOINT_ID, type EntireChange, type EntireTimeline, type EntireTimelineEntry, type EntireTrail, type GitGraphCommit } from "@ancientvoid/contracts";

/**
 * ADR-0130 / EPIC-P91 T91.11: Zuordnung der Entire-Daten zum Git-Graphen — reine
 * Funktionen. Alle Texte stammen von außen: Daten, nie Anweisungen.
 */

/**
 * Herkunft der beiden Präfixe: Der Hub legt den Trail eines Dark-Laufs
 * (EPIC-P91 T91.12) mit dem Titel `Ralph dark: <ziel>` auf dem Branch
 * `ralph/<ziel>` an (Branch-Name: ADR-0110 §5). Der Vertrag trägt kein
 * Loop-Feld, deshalb erkennt die PWA ihn an **beiden** Präfixen.
 */
const DARK_TRAIL_TITLE_PREFIX = "Ralph dark: ";
const DARK_TRAIL_BRANCH_PREFIX = "ralph/";

export function isDarkTrail(title: string, branch: string): boolean {
  return title.startsWith(DARK_TRAIL_TITLE_PREFIX) && branch.startsWith(DARK_TRAIL_BRANCH_PREFIX);
}

/** Nur https wird verlinkt — auch wenn der Hub schon filtert. */
export function safeLink(url: string | undefined): string | undefined {
  return url?.startsWith("https://") ? url : undefined;
}

/** Nur diese Form darf als Abfrage an den Hub gehen (Trailer sind fremder Text). */
export function isQueryableCheckpoint(id: string): boolean {
  return ENTIRE_CHECKPOINT_ID.test(id);
}

export type TimelineLoad = { state: "loading" } | { state: "failed"; message: string } | { state: "ready"; timeline: EntireTimeline };

/** Ein Band: ein Branch eines Trails (oder ein Trail ohne Branch in diesem Repo). */
export interface TrailBandModel {
  key: string;
  trail: EntireTrail;
  change: EntireChange | null;
  /** Neuester geladener Commit, auf den der Branch zeigt; null = nicht im Verlauf. */
  tipSha: string | null;
}

export interface TrailEntryModel {
  /** Band, aus dessen Timeline der Eintrag stammt. */
  bandKey: string;
  branch: string;
  entry: EntireTimelineEntry;
  /** Passende Commit-Zeile; null = keine im geladenen Verlauf. */
  commit: GitGraphCommit | null;
}

export function bandKey(trail: number, branch: string): string {
  return `${trail}:${branch}`;
}

export function trailBands(trails: readonly EntireTrail[], commits: readonly GitGraphCommit[]): TrailBandModel[] {
  return trails.flatMap((trail): TrailBandModel[] => {
    if (trail.changes.length === 0) return [{ key: bandKey(trail.number, ""), trail, change: null, tipSha: null }];
    return trail.changes.map((change) => ({
      key: bandKey(trail.number, change.branch),
      trail,
      change,
      // `commits` ist neueste zuerst: lokaler und Remote-Ref zählen gleich.
      tipSha: commits.find((c) => c.refs.includes(change.branch) || c.refs.includes(`origin/${change.branch}`))?.sha ?? null,
    }));
  });
}

/** Volle SHA oder eindeutige Kurzform (ab 7 Zeichen). */
export function matchCommit(sha: string | undefined, commits: readonly GitGraphCommit[]): GitGraphCommit | null {
  if (!sha || sha.length < 7) return null;
  const hits = commits.filter((c) => c.sha.startsWith(sha));
  return hits.length === 1 ? hits[0]! : null;
}

export interface PlacedTimelines {
  /** Einträge je Commit-Zeile. */
  bySha: Map<string, TrailEntryModel[]>;
  /** Alle Einträge je Band, in der Reihenfolge der Timeline (neueste zuerst). */
  byBand: Map<string, TrailEntryModel[]>;
}

/** Verteilt jeden Eintrag; keiner fällt weg — ohne Zeile bleibt `commit: null`. */
export function placeTimelines(bands: readonly TrailBandModel[], loads: ReadonlyMap<string, TimelineLoad>, commits: readonly GitGraphCommit[]): PlacedTimelines {
  const bySha = new Map<string, TrailEntryModel[]>();
  const byBand = new Map<string, TrailEntryModel[]>();
  for (const band of bands) {
    const load = loads.get(band.key);
    if (!band.change || load?.state !== "ready") continue;
    const branch = band.change.branch;
    const list = load.timeline.entries.map((entry): TrailEntryModel => ({ bandKey: band.key, branch, entry, commit: matchCommit(entry.commitSha, commits) }));
    byBand.set(band.key, list);
    for (const item of list) {
      if (!item.commit) continue;
      const row = bySha.get(item.commit.sha) ?? [];
      row.push(item);
      bySha.set(item.commit.sha, row);
    }
  }
  return { bySha, byBand };
}
