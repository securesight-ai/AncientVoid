import type {
  SearchIndexState,
  SessionSearchMode,
  SessionTextHit,
  TranscriptRole,
} from "@ancientvoid/contracts";

export const ROLES: readonly TranscriptRole[] = ["user", "assistant", "thinking", "tool", "system"];

export interface SessionTextSearchOptions {
  q: string;
  limit?: number;
  offset?: number;
  roles?: readonly TranscriptRole[];
  /** exakte Projektpfad der Session */
  project?: string;
  /** jede Session, deren Projekt unter diesem Wurzelverzeichnis liegt */
  projectRoot?: string;
  sessionId?: string;
  sinceHours?: number;
}

export interface SessionTextSearchResult {
  hits: SessionTextHit[];
  total: number;
  /** Auf welcher Stufe gefunden wurde (`and` / `teil` / `or`) — die Oberfläche
   * sagt es dazu, sonst hält man eine Teilwort- oder ODER-Liste für Wortfunde. */
  mode: SessionSearchMode;
  /** Für die Stufe `typo`: die Wörter, nach denen tatsächlich gefunden wurde. */
  corrected?: string[];
  /** Ähnliches Wort mit **mehr** Fundstellen: „tokdek“ trifft nur die eigene
   * Tippfrage, „tokdeck“ zwanzig echte Stellen. Vorschlagen, nicht verstecken. */
  suggest?: { term: string; count: number }[];
  facets: { role: TranscriptRole; count: number }[];
  index: SearchIndexState;
}

export interface StateRow {
  session_id: string;
  byte_offset: number;
  size: number;
  mtime_ms: number;
}
