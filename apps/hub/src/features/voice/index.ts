/**
 * EPIC-P112 T112.34 — öffentliche Tür von voice (D4).
 * VoiceIo-Defaults (node:* hinter Ports); STT/TTS-Routen ohne presentation-I/O.
 */
import { setVoiceIoDefaults } from "./application/io-defaults.ts";
import type { VoiceIo } from "./application/ports.ts";
import { createNodeVoiceIo } from "./infrastructure/node-io.ts";

/** Feature-Tür bindet node:*-Defaults, bevor Module ohne explizite Ports laufen. */
export function defaultVoiceIo(): VoiceIo {
  return createNodeVoiceIo();
}

setVoiceIoDefaults(defaultVoiceIo());

/** D4: genau ein Parameter, Felder Pflicht (kein `?`). */
export interface VoiceFeatureDeps {
  /** Datei-/Prozess-I/O — infrastructure liefert `createNodeVoiceIo()`. */
  io: VoiceIo;
}

/** D4: genau ein Parameter — setzt IO-Defaults für STT-Konvertierung/Stream-Key. */
export function createVoiceFeature(deps: VoiceFeatureDeps): { io: VoiceIo } {
  setVoiceIoDefaults(deps.io);
  return { io: deps.io };
}

export type { VoiceIo } from "./application/ports.ts";
export type { SttConfig } from "./presentation/stt.routes.ts";
export { projectVocabulary, makeSttProbe, sttHealthUrl, registerSttRoutes } from "./presentation/stt.routes.ts";
export { registerTtsRoutes, makeTtsProbe } from "./presentation/tts.routes.ts";
export { sttModuleConfig } from "./presentation/stt-wiring.ts";
