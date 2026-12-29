// Regel 7 (ADR-0146): Strukturkopie der gebrauchten SessionManager-Flaeche;
// das echte Objekt wird von der Composition durchgereicht.
// EPIC-P112 T112.41: node:crypto/fs hinter SwarmIo (infrastructure).
import type { NormalizedEvent, SessionRecord } from "@ancientvoid/contracts";

export interface SwarmSessionsPort {
  create(spec: unknown, actor?: string, options?: { allowSecrets?: boolean; requireSkill?: boolean }): Promise<SessionRecord>;
  steer(sessionId: string, input: { kind: "prompt"; text: string }, actor?: string, meta?: { allowSecrets?: boolean }): Promise<unknown>;
  stop(sessionId: string, actor?: string): Promise<unknown>;
  get(sessionId: string): SessionRecord | undefined;
  tail(sessionId: string, afterSeq: number, limit?: number): Promise<NormalizedEvent[]>;
  readBlob(sessionId: string, hash: string): Promise<Buffer>;
  writeBlobRef(sessionId: string, data: string | Uint8Array): Promise<string>;
}

/**
 * Hafen für Journal/Snapshot und UUID — application kennt nur diesen Griff;
 * infrastructure bindet node:crypto und node:fs(/promises).
 */
export interface SwarmIo {
  randomUUID(): string;
  existsSync(path: string): boolean;
  mkdir(path: string, opts?: { recursive?: boolean }): Promise<void>;
  readFileUtf8(path: string): Promise<string>;
  /** `flag: "a"` hängt an (Journalzeile). */
  writeFileUtf8(path: string, data: string, opts?: { flag?: string }): Promise<void>;
  rename(from: string, to: string): Promise<void>;
}
