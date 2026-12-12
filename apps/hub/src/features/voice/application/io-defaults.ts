/**
 * EPIC-P112 T112.34: Defaults für VoiceIo, gesetzt von der Feature-Tür (index.ts).
 * application/presentation importieren kein node:fs/child_process; Tests laden die Tür.
 */
import type { VoiceIo } from "./ports.ts";

let defaults: VoiceIo | null = null;

export function setVoiceIoDefaults(next: VoiceIo): void {
  defaults = next;
}

export function voiceIo(): VoiceIo {
  if (!defaults) {
    throw new Error("voice io defaults unset — import features/voice/index.ts first");
  }
  return defaults;
}
