/**
 * EPIC-P112 T112.144 — Composition verdrahtet die voice-Tür (D4).
 * I/O, HTTP, Uhr und Timer als Ports; Production: die Bindungen der Tür.
 */
import {
  createVoiceFeature,
  defaultClock,
  defaultTimers,
  defaultVoiceHttp,
  defaultVoiceIo,
  type VoiceFeature,
  type VoiceHttp,
  type VoiceIo,
} from "../features/voice/index.ts";

export interface WireVoiceInput {
  /** Tests können den Port überschreiben; Production: defaultVoiceIo(). */
  io?: VoiceIo | undefined;
  /** HTTP für whisper und TTS — Tests injizieren hier ihren Attrappen-Dienst. */
  http?: VoiceHttp | undefined;
}

export function wireVoice(input: WireVoiceInput = {}): VoiceFeature {
  return createVoiceFeature({
    io: input.io ?? defaultVoiceIo(),
    http: input.http ?? defaultVoiceHttp(),
    clock: defaultClock(),
    timers: defaultTimers(),
  });
}
