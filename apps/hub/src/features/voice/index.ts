/**
 * EPIC-P112 T112.144 — öffentliche Tür von voice (D4).
 * I/O, HTTP, Uhr und Timer kommen als Ports (infrastructure bindet node:*, fetch, Timer);
 * presentation übersetzt nur.
 */
import type { Clock, Timers, VoiceHttp, VoiceIo } from "./application/ports.ts";
import type { VoiceFeature } from "./application/api.ts";
import { createSttUseCases } from "./application/stt.ts";
import { createTtsUseCases } from "./application/tts.ts";
import type { SttEngine } from "./application/engine.ts";
import { createLocalSttEngine } from "./infrastructure/local-engine.ts";
import { createNodeTimers, createNodeVoiceHttp, createNodeVoiceIo, createSystemClock } from "./infrastructure/node-io.ts";
import { createSttStreamClient } from "./infrastructure/stt-stream-client.ts";
import { createTtsClient } from "./infrastructure/tts-client.ts";
import { createWhisperClient } from "./infrastructure/whisper-client.ts";
import { sttModuleConfig } from "./infrastructure/stt-config.ts";
import { registerSttRoutes } from "./presentation/stt.routes.ts";
import { registerTtsRoutes } from "./presentation/tts.routes.ts";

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

export function defaultTimers(): Timers {
  return createNodeTimers();
}

/** D4: genau ein Parameter, Felder Pflicht (kein `?`). */
export interface VoiceFeatureDeps {
  /** Datei-/Prozess-I/O — infrastructure liefert `createNodeVoiceIo()`. */
  io: VoiceIo;
  /** HTTP an whisper und den TTS-Dienst — Production: globales fetch, Tests: Attrappe. */
  http: VoiceHttp;
  clock: Clock;
  timers: Timers;
  /** Die eigene Spracherkennung des Hubs (ADR-0195); Tests ohne sie übergeben `undefined`. */
  engine: SttEngine | undefined;
}

/** D4: genau ein Parameter — die Fabrik bindet die Ports an Clients und Use Cases. */
export function createVoiceFeature(deps: VoiceFeatureDeps): VoiceFeature {
  const whisper = createWhisperClient({ io: deps.io, http: deps.http, clock: deps.clock });
  const tts = createTtsClient({ http: deps.http });
  const stream = createSttStreamClient({ io: deps.io, timers: deps.timers });
  const shared = { http: deps.http, clock: deps.clock, timers: deps.timers };
  return {
    stt: (cfg, projects) => createSttUseCases({ ...shared, whisper, stream, projects, engine: deps.engine }, cfg),
    tts: (settings) => createTtsUseCases({ ...shared, tts, settings }),
  };
}

export type { SttEngine } from "./application/engine.ts";
export type { VoiceHttp, VoiceIo } from "./application/ports.ts";
export type { SttConfig, VoiceFeature } from "./application/api.ts";
export { projectVocabulary } from "./domain/vocabulary.ts";
export { sttHealthUrl } from "./domain/stt.ts";
export { makeSttProbe, makeTtsProbe } from "./application/probe.ts";
export { createLocalSttEngine, registerSttRoutes, registerTtsRoutes, sttModuleConfig };
