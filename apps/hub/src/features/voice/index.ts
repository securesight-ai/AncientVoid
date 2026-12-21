/**
 * EPIC-P112 T112.144 — öffentliche Tür von voice (D4).
 * I/O, HTTP und Uhr kommen als Ports (infrastructure bindet node:*, fetch, die Uhr);
 * presentation übersetzt nur.
 */
import type { Clock, VoiceHttp, VoiceIo } from "./application/ports.ts";
import type { VoiceFeature } from "./application/api.ts";
import { createTtsUseCases } from "./application/tts.ts";
import { createNodeVoiceHttp, createNodeVoiceIo, createSystemClock } from "./infrastructure/node-io.ts";
import { createTtsClient } from "./infrastructure/tts-client.ts";

/** Produktions-Bindungen der Ports; die Composition reicht sie durch, Tests dürfen einzeln überschreiben. */
export function defaultVoiceIo(): VoiceIo {
  return createNodeVoiceIo();
}

export function defaultVoiceHttp(): VoiceHttp {
  return createNodeVoiceHttp();
}

export function defaultClock(): Clock {
  return createSystemClock();
}

/** D4: genau ein Parameter, Felder Pflicht (kein `?`). */
export interface VoiceFeatureDeps {
  /** Datei-/Prozess-I/O — infrastructure liefert `createNodeVoiceIo()`. */
  io: VoiceIo;
  /** HTTP an den TTS-Dienst — Production: globales fetch, Tests: Attrappe. */
  http: VoiceHttp;
  clock: Clock;
}

/** D4: genau ein Parameter — die Fabrik bindet die Ports an Clients und Use Cases. */
export function createVoiceFeature(deps: VoiceFeatureDeps): VoiceFeature {
  const tts = createTtsClient({ http: deps.http });
  return {
    io: deps.io,
    tts: (settings) => createTtsUseCases({ http: deps.http, clock: deps.clock, tts, settings }),
  };
}

export type { VoiceHttp, VoiceIo } from "./application/ports.ts";
export type { SttConfig } from "./presentation/stt.routes.ts";
export type { VoiceFeature } from "./application/api.ts";
export { projectVocabulary, makeSttProbe, sttHealthUrl, registerSttRoutes } from "./presentation/stt.routes.ts";
export { registerTtsRoutes } from "./presentation/tts.routes.ts";
export { makeTtsProbe } from "./application/probe.ts";
export { sttModuleConfig } from "./presentation/stt-wiring.ts";
