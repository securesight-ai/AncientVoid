/**
 * EPIC-P101 T101.21 — strukturelle Adapter ohne Feature-Import.
 * Composition reicht SessionManager/TokenService herein; Route-Kontext
 * darf den Port defaulten, ohne composition/ zu importieren.
 */
import type {
  NormalizedEvent,
  SessionActivity,
  SessionRecord,
  WsStreamFrames,
} from "@ancientvoid/contracts";
import type { SessionContext } from "./context.ts";

interface SessionAuthIdentity {
  label: string;
  capabilities: string[];
}

/** Bearer-/Geräte-Token für Hub-HTTP/WS (EPIC-P101 E2 / P112 M3). */
export interface SessionAuth {
  verify(token: string): boolean;
  identify(token: string): SessionAuthIdentity | null;
  hasHash(hash: string): boolean;
}

/** Quelle für SessionContext — erfüllt von SessionManager. */
export interface SessionContextSource {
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

export function sessionContextFrom(source: SessionContextSource): SessionContext {
  return {
    get: (sessionId) => source.get(sessionId),
    list: () => source.list(),
    require: (sessionId) => source.require(sessionId),
    workdirOf: (sessionId) => source.workdirOf(sessionId),
    hasLiveWorker: (sessionId) => source.hasLiveWorker(sessionId),
    openActivities: (sessionId) => source.openActivities(sessionId),
    subscribe: (sessionId, cb) => source.subscribe(sessionId, cb),
    subscribeFrames: (sessionId, cb) => source.subscribeFrames(sessionId, cb),
    tail: (sessionId, afterSeq, limit) => source.tail(sessionId, afterSeq, limit),
  };
}

/** Quelle für SessionAuth — erfüllt von TokenService. */
export interface SessionAuthSource {
  verify(token: string): boolean;
  identify(token: string): { label: string; capabilities: string[] } | null;
  hasHash(hash: string): boolean;
}

export function sessionAuthFrom(source: SessionAuthSource): SessionAuth {
  return {
    verify: (token) => source.verify(token),
    identify: (token) => source.identify(token),
    hasHash: (hash) => source.hasHash(hash),
  };
}
