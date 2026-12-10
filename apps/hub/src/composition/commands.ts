/**
 * EPIC-P106 T106.20 — Composition-Bindung für `commands` (ADR-0146): das Modell-Tor zeigt auf
 * die Pforte des Features inference (T106.51).
 */
import { hintergrundAnfrage } from "../features/inference/application/pforte.ts";
import type { Pforte } from "../features/inference/index.ts";
import { createCommandsFeature, type CommandsApi } from "../features/commands/index.ts";

/**
 * Composition Root: bindet das Modell-Tor an inference und hält dabei die Pforte fest —
 * `commands` bekommt sie nie zu Gesicht (BUG-0272: Anfragen laufen durch die Pforte).
 */
export function wireCommands(inferenzPforte: Pforte | null | undefined): CommandsApi {
  return createCommandsFeature({
    tor: {
      hintergrundAnfrage: (modell, url, inhaber, warum, ausführen) =>
        hintergrundAnfrage(inferenzPforte ?? undefined, modell, url, inhaber, warum, ausführen),
    },
  });
}
