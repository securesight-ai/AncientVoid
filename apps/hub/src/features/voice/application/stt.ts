/**
 * EPIC-P112 T112.144: STT-Use Cases — Auskunft über die Sonde, ein Diktat über die whisper-Kette
 * (ffmpeg, multipart-POST), Streams als Sitzungen.
 */
import { streamLanguage, tidyTranscript, wavAudioMs } from "../domain/stt.ts";
import { projectVocabulary, speechPhrases, whisperPrompt } from "../domain/vocabulary.ts";
import { samplesOf } from "../domain/wav.ts";
import type { SttEngine } from "./engine.ts";
import { createEngineStreamClient } from "./engine-stream.ts";
import { makeSttProbe } from "./probe.ts";
import { createSttStreamSessions } from "./stt-stream.ts";
import type { Clock, SttStreamClient, Timers, VoiceHttp, WhisperClient } from "./ports.ts";
import type { SttConfig, SttDictation, SttStatus, SttTranscription, SttUseCases } from "./api.ts";

export interface SttUseCasesDeps {
  whisper: WhisperClient;
  stream: SttStreamClient;
  http: VoiceHttp;
  clock: Clock;
  timers: Timers;
  projects: () => Promise<string[]>;
  /** Die eigene Erkennung (ADR-0195); ist sie eingerichtet, geht sie vor — sonst `null`. */
  engine: SttEngine | null;
}

const DEFAULT_STREAM_ENGINE = "Nemotron 3.5 ASR Streaming";

export function createSttUseCases(deps: SttUseCasesDeps, cfg: SttConfig | undefined): SttUseCases {
  const live = cfg
    ? { cfg, probe: makeSttProbe({ url: cfg.url, http: deps.http, clock: deps.clock }), dictation: createSttDictation(deps, cfg) }
    : undefined;
  const own = deps.engine ? createEngineDictation(deps, deps.engine, cfg?.language === "en" ? "en" : "de") : undefined;
  return {
    async status(): Promise<SttStatus> {
      const engine = deps.engine?.ready();
      if (engine) return { available: true, engine, language: cfg?.language ?? "de", local: true, streaming: true, checkedMsAgo: 0 };
      if (!live) return { available: false, streaming: false, reason: "keine lokale Spracherkennung konfiguriert" };
      const check = await live.probe();
      if (!check.ok) return { available: false, streaming: false, local: true, reason: "eigene Spracherkennung nicht erreichbar", checkedMsAgo: check.ageMs };
      return { available: true, engine: live.cfg.engine, language: live.cfg.language, local: true, streaming: Boolean(live.cfg.streaming), checkedMsAgo: check.ageMs };
    },
    dictation: () => (deps.engine?.ready() ? own : live?.dictation),
    engine: deps.engine,
    other: cfg?.engine ?? null,
  };
}

function createEngineDictation(deps: SttUseCasesDeps, engine: SttEngine, fallback: "de" | "en"): SttDictation {
  const sessions = Object.fromEntries((["de", "en"] as const).map((language) => [
    language,
    createSttStreamSessions(
      { client: createEngineStreamClient({ engine, clock: deps.clock }), timers: deps.timers },
      { url: "", endpointingMs: 0, engine: engine.status(null).engine, language, speechContext: async () => [] },
    ),
  ]));
  return {
    async transcribe(audio, mime, language): Promise<SttTranscription> {
      const started = deps.clock.nowMs();
      let samples = mime.includes("wav") ? samplesOf(audio) : null;
      if (!samples) {
        try {
          // Ein WAV in anderer Form (Gleitkomma, 44,1 kHz) muss ebenfalls gewandelt werden, deshalb ohne den Typ.
          samples = samplesOf(await deps.whisper.toWav(audio, ""));
        } catch (err) {
          return { ok: false, stage: "convert", detail: err instanceof Error ? err.message.slice(0, 80) : "ffmpeg" };
        }
      }
      if (!samples) return { ok: false, stage: "convert", detail: "kein Ton" };
      const converted = deps.clock.nowMs();
      try {
        const text = await engine.transcribe(samples, language ?? fallback);
        return { ok: true, text, engine: engine.status(null).engine, audioMs: Math.round(samples.length / 16), convertMs: converted - started, latencyMs: deps.clock.nowMs() - started };
      } catch (err) {
        return { ok: false, stage: "upstream", detail: err instanceof Error ? err.message.slice(0, 80) : "Fehler" };
      }
    },
    streams: (language) => sessions[language ?? fallback],
  };
}

function createSttDictation(deps: SttUseCasesDeps, cfg: SttConfig): SttDictation {
  const projectNames = async (): Promise<string> => projectVocabulary(await deps.projects().catch(() => []));
  const streaming = cfg.streaming;
  const sessions = streaming
    ? createSttStreamSessions(
        { client: deps.stream, timers: deps.timers },
        {
          url: streaming.url,
          endpointingMs: streaming.endpointingMs,
          engine: streaming.engine ?? DEFAULT_STREAM_ENGINE,
          language: streamLanguage(cfg.language),
          speechContext: async () => speechPhrases(cfg.vocabulary, await projectNames()),
          ...(streaming.apiKeyFile ? { apiKeyFile: streaming.apiKeyFile } : {}),
        },
      )
    : undefined;
  return {
    async transcribe(audio, mime, language): Promise<SttTranscription> {
      const started = deps.clock.nowMs();
      let wav: Buffer;
      try {
        wav = await deps.whisper.toWav(audio, mime);
      } catch (err) {
        return { ok: false, stage: "convert", detail: err instanceof Error ? err.message.slice(0, 80) : "ffmpeg" };
      }
      const converted = deps.clock.nowMs();
      // T10.2: the configured words plus this hub's project names.
      const prompt = whisperPrompt(cfg.vocabulary, await projectNames());
      try {
        const out = await deps.whisper.transcribe(wav, { url: cfg.url, timeoutMs: cfg.timeoutMs, language: language ?? cfg.language, prompt });
        return {
          ok: true,
          text: tidyTranscript(out.text),
          engine: cfg.engine,
          audioMs: wavAudioMs(wav.length),
          convertMs: converted - started,
          latencyMs: deps.clock.nowMs() - started,
        };
      } catch (err) {
        return { ok: false, stage: "upstream", detail: err instanceof Error ? err.message.slice(0, 80) : "Fehler" };
      }
    },
    streams: () => sessions,
  };
}
