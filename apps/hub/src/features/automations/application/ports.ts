import type { LoopDarkOutcome, NormalizedEvent, SessionRecord } from "@ancientvoid/contracts";

// ADR-0146 (Regel 7): Spiegel der Plattform-Formen — das Feature importiert nicht nach `core`,
// die Komposition reicht die echten Implementierungen durch dieselben Formen ins Feature.

/** Der SessionManager der Plattform in Hafen-Form: nur die Fläche, die Automationen gebrauchen. */
export interface SessionManager {
  create(spec: unknown, actor?: string, options?: { allowSecrets?: boolean }): Promise<SessionRecord>;
  get(sessionId: string): SessionRecord | undefined;
  tail(sessionId: string, afterSeq: number, limit?: number): Promise<NormalizedEvent[]>;
}

/** Die Absage-Codes des Dark-Ledgers in Hafen-Form (Strukturkopie — die Werte sind eingefroren). */
export type DarkRefusalCode = "off" | "limit" | "duplicate" | "state";

/** Die Dark Factory der Plattform in Hafen-Form: nur die Fläche, die Automationen gebrauchen. */
export interface DarkFactory {
  allowsProject(project: string): boolean;
  preflight(project: string, target: string): { ok: true } | { ok: false; code: DarkRefusalCode; reason: string };
  refusalFor(sessionId: string): { code: DarkRefusalCode; reason: string } | null;
  outcome(sessionId: string): LoopDarkOutcome | "open" | null;
}
