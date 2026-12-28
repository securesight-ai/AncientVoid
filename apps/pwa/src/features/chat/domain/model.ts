import { contextMetadataOf, updateContextMetadata } from "@ancientvoid/contracts";
import type { ChatEvent } from "./transcript.ts";

/**
 * Das tatsächlich gemeldete Modell einer Chat-Sitzung.
 *
 * `session.model` enthält nur die gewählte Modellkennung. Läuft der Adapter mit einer
 * Hub-Vorgabe (etwa `ANTHROPIC_MODEL`), meldet der Harness das echte Modell erst im Ereignis.
 * Die Fläche zeigt genau dieses belegte Modell statt eine Wahl zu erfinden.
 */
export function effectiveModelFromEvents(events: readonly ChatEvent[]): string | null {
  let current: { model: string | null; windowTokens: number | null; maxOutputTokens: number | null } | null = null;
  for (const event of [...events].sort((a, b) => a.seq - b.seq)) {
    if (event.type !== "system") continue;
    const update = contextMetadataOf(event.payload);
    if (update === null) continue;
    current = updateContextMetadata(current, update);
  }
  return current?.model ?? null;
}
