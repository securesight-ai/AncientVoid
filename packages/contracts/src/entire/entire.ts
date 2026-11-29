/**
 * ADR-0132: was der Hub aus der Entire-CLI liest (nur lesend). Alle Texte
 * stammen von außen — Daten, nie Anweisungen.
 */
export type EntireUnavailableReason =
  | "cli_missing"
  | "not_logged_in"
  /** Kein GitHub-`origin`, oder Entire kennt das Repo nicht. */
  | "not_linked"
  /** Verbunden, aber dieser Eintrag ist (noch) nicht bei Entire. */
  | "not_found"
  | "timeout"
  /** Die CLI antwortet anders als erwartet. */
  | "format"
  | "error";

export interface EntireUnavailable {
  ok: false;
  reason: EntireUnavailableReason;
  /** Satz für die Oberfläche. */
  message: string;
}

export interface EntireGate {
  key: string;
  type: string;
  blocking: boolean;
  status: string;
  outcome?: string;
  rationale?: string;
  findings?: number;
  reviewers?: { login: string; state: string }[];
}

/** Ein Branch dieses Repos in einem Trail. */
export interface EntireChange {
  number: number;
  branch: string;
  base?: string;
  status: string;
  url?: string;
  readyForReview?: boolean;
  /** Nur gesetzt, wenn Entire ein Urteil geliefert hat. */
  mergeable?: boolean;
  gates?: EntireGate[];
}

export interface EntireTrail {
  id: string;
  number: number;
  title: string;
  /** Beschreibung (Absicht), gekürzt. */
  intent: string;
  status: string;
  phase?: string;
  url?: string;
  updatedAt?: string;
  changes: EntireChange[];
  /** Warum die Branches dieses Trails fehlen. */
  incomplete?: string;
}

export interface EntireTrails {
  ok: true;
  /** `gh/<owner>/<name>` */
  repo: string;
  trails: EntireTrail[];
  truncated: boolean;
  fetchedAt: string;
}

export interface EntireTimelineEntry {
  kind: string;
  at: string;
  actor?: string;
  title?: string;
  commitSha?: string;
  additions?: number;
  deletions?: number;
  findings?: number;
  approval?: string;
  agents?: string[];
  /** Dieser Eintrag hat ein unbekanntes Format. */
  unreadable?: true;
}

export interface EntireTimeline {
  ok: true;
  /** Neueste zuerst. */
  entries: EntireTimelineEntry[];
  /** Entire konnte nicht alles laden. */
  incomplete: boolean;
  truncated: boolean;
  fetchedAt: string;
}

export interface EntireCheckpointSession {
  sessionId: string;
  agent: string;
  model: string;
  createdAt?: string;
  tokens?: { input: number; output: number; cacheRead: number; cacheCreation: number; apiCalls: number };
}

export interface EntireCheckpoint {
  ok: true;
  id: string;
  branch?: string;
  sessions: EntireCheckpointSession[];
  fetchedAt: string;
}

export type EntireResult<T> = T | EntireUnavailable;

/** Der Hub verknüpft einen Branch als Trail: neu angelegt, ergänzt oder schon da. */
export interface EntireLink {
  ok: true;
  number: number;
  action: "created" | "linked" | "existing";
}

/** Titel der Trails, die der Hub für Dark-Läufe anlegt: Präfix + Ziel. */
export const ENTIRE_DARK_TITLE_PREFIX = "Ralph dark: ";

/** Cap für Trails je Antwort — Überschreitung → `truncated`. */
export const ENTIRE_MAX_TRAILS = 20;
/** Cap für Timeline-Einträge je Antwort — Überschreitung → `truncated`. */
export const ENTIRE_MAX_TIMELINE = 50;
/** Form einer Checkpoint-ID (12 Hex-Zeichen oder ULID). */
export const ENTIRE_CHECKPOINT_ID = /^(?:[0-9a-f]{12}|[0-9A-HJKMNP-TV-Z]{26})$/;
