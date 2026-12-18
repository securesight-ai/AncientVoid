/**
 * EPIC-P112 T112.34 — öffentliche Tür von voice (D4).
 * VoiceIo als Parameter (node:* hinter Ports); STT/TTS-Routen ohne presentation-I/O.
 */
import type { VoiceIo } from "./application/ports.ts";
import { createNodeVoiceIo } from "./infrastructure/node-io.ts";

/** Node-Implementierung des I/O-Ports; die Composition reicht sie durch. */
export function defaultVoiceIo(): VoiceIo {
  return createNodeVoiceIo();
}

/** D4: genau ein Parameter, Felder Pflicht (kein `?`). */
export interface VoiceFeatureDeps {
  /** Datei-/Prozess-I/O — infrastructure liefert `createNodeVoiceIo()`. */
  io: VoiceIo;
}

/** D4: genau ein Parameter — reicht das I/O für STT-Konvertierung/Stream-Key durch. */
export function createVoiceFeature(deps: VoiceFeatureDeps): { io: VoiceIo } {
  return { io: deps.io };
}

export type { VoiceIo } from "./application/ports.ts";
export type { SttConfig } from "./presentation/stt.routes.ts";
export { projectVocabulary, makeSttProbe, sttHealthUrl, registerSttRoutes } from "./presentation/stt.routes.ts";
export { registerTtsRoutes, makeTtsProbe } from "./presentation/tts.routes.ts";
export { sttModuleConfig } from "./presentation/stt-wiring.ts";
