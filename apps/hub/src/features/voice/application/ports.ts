/**
 * EPIC-P112 T112.144: Häfen von voice — application und presentation kennen nur diese Griffe;
 * infrastructure bindet node:*, fetch und die Uhr.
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
  get(key: string): string | null;
  set(key: string, value: string | null): void;
  ttsView(): TtsSettingsView;
}
