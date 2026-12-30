/**
 * EPIC-P112 T112.144: Häfen von voice — application und presentation kennen nur diese Griffe;
 * infrastructure bindet node:*, fetch, Timer und Uhr.
 */
import type { TtsSettingsView } from "@ancientvoid/contracts";

export interface VoiceExecOpts {
  timeoutMs?: number;
}

export interface VoiceIo {
  tmpdir(): string;
  mkdtemp(prefix: string): Promise<string>;
  writeFile(path: string, data: Buffer): Promise<void>;
  readFile(path: string): Promise<Buffer>;
  readFileUtf8(path: string): Promise<string>;
  rm(path: string, opts?: { recursive?: boolean; force?: boolean }): Promise<void>;
  execFile(file: string, args: readonly string[], opts?: VoiceExecOpts): Promise<{ stdout: Buffer; stderr: Buffer }>;
  /** `~/…` → Homedir, dann absolut auflösen (stt.streaming.apiKeyFile). */
  resolveHomePath(path: string): string;
}

/** HTTP-Aufruf an einen Sprach-Dienst — Name absichtlich nicht `fetch` (N6); Tests binden eine Attrappe. */
export type VoiceHttp = (url: string, init?: RequestInit) => Promise<Response>;

/** Wanduhr — die Use Cases lesen keine `Date.now()` (Probe-Cache, Latenzen). */
export interface Clock {
  nowMs(): number;
}

export type TimerHandle = NodeJS.Timeout;

/** Timer einer Stream-Sitzung (Öffnen-Timeout, Hartstopp) ohne globale setTimeout. */
export interface Timers {
  set(fn: () => void, ms: number): TimerHandle;
  clear(handle: TimerHandle | undefined): void;
}

export interface WhisperRequest {
  url: string;
  timeoutMs: number;
  language: string;
  /** Wörter, die die Erkennung richtig schreiben soll; leer → kein Feld. */
  prompt: string;
}

/** whisper.cpp: ffmpeg-Wandlung und multipart-POST nach `/inference`. */
export interface WhisperClient {
  /** Audio → 16 kHz mono WAV; ein konformes WAV geht unverändert durch. */
  toWav(audio: Buffer, mime: string): Promise<Buffer>;
  transcribe(wav: Buffer, request: WhisperRequest): Promise<{ text?: string }>;
}

interface TtsRequest {
  url: string;
  text: string;
  speed: number;
  language: "German" | "English";
  timeoutMs: number;
}

/** pocket-tts: multipart-POST → WAV-Bytes. */
export interface TtsClient {
  synthesize(request: TtsRequest): Promise<Buffer>;
}

/** Einstellungen der Sprachausgabe — Struktur des SettingsStore, kein Fremd-Import. */
export interface TtsSettings {
  set(key: string, value: string | null): void;
  ttsView(): TtsSettingsView;
}

/** Ziel eines Diktats bei der Streaming-Erkennung. */
export interface SttStreamTarget {
  url: string;
  language: string;
  endpointingMs: number;
  speechContext: () => Promise<string[]>;
  /** Datei mit dem Bearer-Schlüssel; die erste Zeile zählt. */
  apiKeyFile?: string;
}

/** Was der Dienst meldet; `failure` und `closed` beenden die Sitzung. */
export interface SttStreamSink {
  ready(): void;
  delta(text: string): void;
  /** Der ganze bisherige Text; er ersetzt die vorige Vorschau. */
  preview(text: string): void;
  final(text: string): void;
  failure(message: string): void;
  closed(): void;
}

export interface SttStreamConnection {
  isOpen(): boolean;
  /** false: der Dienst hat noch nicht geöffnet oder sein Puffer ist voll — dann wurde nichts gesendet. */
  sendAudio(chunk: Uint8Array): boolean;
  commit(): void;
  close(): void;
}

export interface SttStreamClient {
  open(target: SttStreamTarget, sink: SttStreamSink): SttStreamConnection;
}
