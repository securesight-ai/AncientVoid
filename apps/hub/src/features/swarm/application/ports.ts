// Regel 7 (ADR-0146): Strukturkopie der gebrauchten SessionManager-Flaeche;
// das echte Objekt wird von der Composition durchgereicht.
import type { NormalizedEvent, SessionRecord } from "@ancientvoid/contracts";

export interface SwarmSessionsPort {
  create(spec: unknown, actor?: string, options?: { allowSecrets?: boolean }): Promise<SessionRecord>;
  steer(sessionId: string, input: { kind: "prompt"; text: string }, actor?: string, meta?: { allowSecrets?: boolean }): Promise<unknown>;
  stop(sessionId: string, actor?: string): Promise<unknown>;
  get(sessionId: string): SessionRecord | undefined;
  tail(sessionId: string, afterSeq: number, limit?: number): Promise<NormalizedEvent[]>;
  readBlob(sessionId: string, hash: string): Promise<Buffer>;
  writeBlobRef(sessionId: string, data: string | Uint8Array): Promise<string>;
}
