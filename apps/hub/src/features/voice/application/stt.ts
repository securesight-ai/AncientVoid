/**
 * EPIC-P112 T112.144: STT-Use Cases — Auskunft über die Sonde, ein Diktat über die whisper-Kette
 * (ffmpeg, multipart-POST), Streams als Sitzungen.
 */
import { streamLanguage, tidyTranscript, wavAudioMs } from "../domain/stt.ts";
import { projectVocabulary, speechPhrases, whisperPrompt } from "../domain/vocabulary.ts";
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
}

const DEFAULT_STREAM_ENGINE = "Nemotron 3.5 ASR Streaming";

export function createSttUseCases(deps: SttUseCasesDeps, cfg: SttConfig | undefined): SttUseCases {
  const live = cfg
    ? { cfg, probe: makeSttProbe({ url: cfg.url, http: deps.http, clock: deps.clock }), dictation: createSttDictation(deps, cfg) }
    : undefined;
  return {
    async status(): Promise<SttStatus> {
      if (!live) return { available: false, streaming: false, reason: "keine lokale Spracherkennung konfiguriert" };
      const check = await live.probe();
      if (!check.ok) return { available: false, streaming: false, local: true, reason: "eigene Spracherkennung nicht erreichbar", checkedMsAgo: check.ageMs };
      return { available: true, engine: live.cfg.engine, language: live.cfg.language, local: true, streaming: Boolean(live.cfg.streaming), checkedMsAgo: check.ageMs };
    },
    dictation: live?.dictation,
  };
}

function createSttDictation(deps: SttUseCasesDeps, cfg: SttConfig): SttDictation {
  const projectNames = async (): Promise<string> => projectVocabulary(await deps.projects().catch(() => []));
  const streaming = cfg.streaming;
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
    streams: streaming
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
      : undefined,
  };
}
