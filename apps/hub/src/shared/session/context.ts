/**
 * EPIC-P101 T101.21 / ADR-0146 E2 — Port „Session-Kontext“ für andere Features.
 * Lesen, Arbeitsverzeichnis, Ereignisse; Implementierung von features/sessions
 * (heute SessionManager) über Composition.
 */
import type {
  NormalizedEvent,
  SessionActivity,
  SessionRecord,
  WsStreamFrames,
} from "@ancientvoid/contracts";

/** Read-only Session-Zugriff zwischen Features — keine SessionManager-Fassade. */
export interface SessionContext {
  get(sessionId: string): SessionRecord | undefined;
  list(): SessionRecord[];
  require(sessionId: string): SessionRecord;
  workdirOf(sessionId: string): string | undefined;
  hasLiveWorker(sessionId: string): Promise<boolean>;
  openActivities(sessionId: string): SessionActivity[];
  subscribe(sessionId: string, cb: (events: NormalizedEvent[]) => void): () => void;
  subscribeFrames(sessionId: string, cb: (frames: WsStreamFrames) => void): () => void;
  tail(sessionId: string, afterSeq: number, limit?: number): Promise<NormalizedEvent[]>;
}
