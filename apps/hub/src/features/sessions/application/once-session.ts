/**
 * EPIC-P117 T117.10 / ADR-0155 §3 — der Wächter der Einmal-Session: an jedem Zustellort dieselbe
 * Frage, einmal je Hub-Lauf aus dem Journal beantwortet (K7) und dann an der Session gemerkt — das
 * Merkmal steht in `session.created` und ändert sich nie, ein Weiterlesen bringt nichts. Fail-closed:
 * ein Journal, das sich nicht lesen lässt, gilt als technische Session — zugestellt wird dann nichts.
 */
import type { NormalizedEvent } from "@ancientvoid/contracts";
import type { LiveSession } from "../domain/session-state.ts";
import { onceSession } from "../domain/technical-target.ts";

/** Ist diese Session eine technische Einmal-Session? Das Merkmal wird an der Session gemerkt, sobald es gelesen ist. */
export type OnceSessionCheck = (session: LiveSession) => Promise<boolean>;

export function onceSessionOf(replay: (sessionId: string) => Promise<NormalizedEvent[]>): OnceSessionCheck {
  return async (session) => {
    if (session.technical === undefined) session.technical = await replay(session.record.id).then(onceSession, () => true);
    return session.technical;
  };
}
