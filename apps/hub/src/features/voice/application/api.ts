/**
 * EPIC-P112 T112.144: öffentliche Typen von voice — was die Tür zurückgibt und die Routen lesen.
 */
import type { TtsStatusResponse } from "@ancientvoid/contracts";
import type { TtsSpeechTarget } from "../domain/tts.ts";
import type { TtsSettings } from "./ports.ts";
import type { SttStreamSessions } from "./stt-stream.ts";

/** STT wie die Hub-Config ihn nennt (`sttModuleConfig` übersetzt den Datei-Abschnitt). */
export interface SttConfig {
  /** whisper-server `/inference` URL (e.g. http://100.64.0.10:8094/inference). */
  url: string;
  engine: string;
  language: string;
  /** Words to spell right (project terms) — a Whisper prompt. */
  vocabulary: string;
  timeoutMs: number;
  streaming?: {
    url: string;
    apiKeyFile?: string;
    endpointingMs: number;
    /** Wie die Streaming-Erkennung heisst — der Endtext soll nicht einen fremden
     *  Produktnamen tragen, wenn unsere eigene Radeon-Erkennung geliefert hat. */
    engine?: string;
  };
}

/** Antwort von `GET /api/stt` — je nach Lage fallen Felder weg. */
export interface SttStatus {
  available: boolean;
  streaming?: boolean;
  local?: boolean;
  engine?: string;
  language?: string;
  reason?: string;
  checkedMsAgo?: number;
}

export type SttTranscription =
  | { ok: true; text: string; engine: string; audioMs: number; convertMs: number; latencyMs: number }
  | { ok: false; stage: "convert"; detail: string }
  | { ok: false; stage: "upstream"; detail: string };

export interface SttDictation {
  /** `language` leer → die konfigurierte Sprache; der Kiosk-Begleiter darf `de`/`en` verlangen. */
  transcribe(audio: Buffer, mime: string, language?: "de" | "en"): Promise<SttTranscription>;
  /** Nur mit `streaming` in der Config. */
  streams: SttStreamSessions | undefined;
}

export interface SttUseCases {
  status(): Promise<SttStatus>;
  /** Ohne Config nicht vorhanden — die Route antwortet dann 501, bevor sie prüft. */
  dictation: SttDictation | undefined;
}

export type TtsSpeech = { ok: true; wav: Buffer } | { ok: false; reason: "queue-full" } | { ok: false; reason: "upstream"; detail: string };

export interface TtsUseCases {
  status(): Promise<TtsStatusResponse>;
  speak(text: string, target: TtsSpeechTarget): Promise<TtsSpeech>;
}

export interface VoiceFeature {
  stt(cfg: SttConfig | undefined, projects: () => Promise<string[]>): SttUseCases;
  tts(settings: TtsSettings): TtsUseCases;
}
