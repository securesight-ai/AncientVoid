/**
 * EPIC-P112 T112.34 — Composition verdrahtet die voice-Tür (D4).
 * I/O hinter VoiceIo; Production: defaultVoiceIo().
 */
import {
  createVoiceFeature,
  defaultVoiceIo,
  type VoiceIo,
} from "../features/voice/index.ts";

export interface WireVoiceInput {
  /** Tests können den Port überschreiben; Production: defaultVoiceIo(). */
  io?: VoiceIo;
}

export function wireVoice(input: WireVoiceInput = {}): { io: VoiceIo } {
  return createVoiceFeature({ io: input.io ?? defaultVoiceIo() });
}
