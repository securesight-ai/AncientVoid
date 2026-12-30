/**
 * EPIC-P112 T112.144 — Composition verdrahtet die voice-Tür (D4).
 * I/O, HTTP, Uhr und Timer als Ports; Production: die Bindungen der Tür.
 */
import { join } from "node:path";
import {
  createLocalSttEngine,
  createVoiceFeature,
  defaultClock,
  defaultTimers,
  defaultVoiceHttp,
  defaultVoiceIo,
  type SttEngine,
  type VoiceFeature,
  type VoiceHttp,
  type VoiceIo,
} from "../features/voice/index.ts";

export interface WireVoiceInput {
  /** Tests können den Port überschreiben; Production: defaultVoiceIo(). */
  io?: VoiceIo | undefined;
  /** HTTP für whisper und TTS — Tests injizieren hier ihren Attrappen-Dienst. */
  http?: VoiceHttp | undefined;
  /** Die eigene Spracherkennung (ADR-0195); sie gehört dem Hub-Boot, weil sie startet und stoppt. */
  engine?: SttEngine | undefined;
}

export function wireSttEngine(dataDir: string, logger: { info(message: string, fields?: Record<string, unknown>): void }): SttEngine {
  return createLocalSttEngine({ dir: join(dataDir, "voice-engine"), log: (message, fields) => logger.info(message, fields) });
}

export function wireVoice(input: WireVoiceInput = {}): VoiceFeature {
  return createVoiceFeature({
    io: input.io ?? defaultVoiceIo(),
    http: input.http ?? defaultVoiceHttp(),
    clock: defaultClock(),
    timers: defaultTimers(),
    engine: input.engine ?? null,
  });
}
