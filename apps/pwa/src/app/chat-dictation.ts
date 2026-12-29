import type { ChatDictationPort } from "../features/chat/application/ports.ts";
import type { createSttFeature } from "../features/stt/index.ts";

/**
 * Die Chat-Fläche hört über dasselbe Ding wie das Diktat der Arbeitsfläche (ADR-0094):
 * Quellenwahl, Aufnahme und Gründe kommen aus dem Spracheingabe-Modul. Diese Datei ist die
 * einzige Kante dazwischen und führt keine eigene Aufnahme ein.
 */
export function chatDictation(stt: ReturnType<typeof createSttFeature>): ChatDictationPort {
  return {
    probe: () => stt.speechProbe(),
    listen: (handlers) => stt.listenContinuous(handlers),
  };
}
