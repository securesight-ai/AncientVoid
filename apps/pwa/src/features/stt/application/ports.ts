/** Port-Typen für stt (T112.95). */
import type { ReplaySummary } from "../../../shared/session/stt-replay.ts";

/**
 * BUG-0177: durchgehende Diktat-Erkennung mit Wort-für-Wort-Vorschau.
 *
 * Die Erkennung bleibt an, bis die Person
 * selbst stoppt: Chrome beendet eine continuous-Erkennung trotzdem intern
 * (Stille, Netz, Endpointing), also startet dieser Handler sie neu und haelt die
 * finalen Segmente fest. ZwischenErgebnisse gehen als Vorschau ins UI.
 *
 * Cloud-Hinweis (Web Speech geht meist an einen Dienst des Browsers) bleibt beim
 * Aufrufer in der UI, nicht hier.
 */
export interface ContinuousSttCallbacks {
  /** aktueller Stand: finale Segmente + noch laufender (nicht finaler) Text */
  onPreview?: (text: string) => void;
  /** je abgeschlossenem, finalem Segment */
  onSegment?: (segment: string) => void;
  /** Zaehler der Neustarts, damit die UI "laeuft noch" beweisen kann */
  onRestarts?: (count: number) => void;
  onEnd?: (info: { reason: "stopped" | "fatal" | "restarted-out"; message?: string; heard: boolean; text: string }) => void;
}

export interface ContinuousSttHandle {
  /** wie von Hand gestoppt: ausstehende Finale werden noch uebernommen */
  stop(): void;
  /** sofort abbrechen, nichts nachwarten */
  abort(): void;
}

export interface LocalTranscript {
  text: string;
  engine: string;
  /** Speech end (stop tap) → text in the field, milliseconds (K6). */
  k6Ms: number;
  serverMs: number;
}

export type PasteResult = "pasted" | "clipboard-only" | "nowhere";
export interface PasteOptions {
  shelve?: boolean;
  origin?: "diktat";
}

/** Mehrstufige Ablage der App. Spracheingaben landen dort nur als Diktat. */
export interface SttShelf {
  push(text: string, origin: "diktat"): unknown;
}

interface SttStatus {
  available: boolean;
  engine?: string;
  streaming?: boolean;
}

export interface SttRecorder {
  start(onAutoStop: () => void, callbacks?: { onPartial?: (text: string) => void; onStreamError?: (message: string) => void }): Promise<void>;
  stop(): Promise<Blob>;
  track(): MediaStreamTrack | undefined;
  cancel(): void;
  transcribe(blob: Blob): Promise<LocalTranscript>;
}

/** Was das Gerät und der Hub an Erkennung können. */
export interface SttEnginePort {
  speechRecognitionSupported(): boolean;
  recordingSupported(): boolean;
  startContinuousStt(lang: "de-DE" | "en-US", callbacks: ContinuousSttCallbacks): ContinuousSttHandle;
  sttStatus(): Promise<SttStatus>;
  refreshSttStatus(): Promise<SttStatus>;
  createRecorder(): SttRecorder;
  /** Meldet einmal Stille nach gesprochenen Worten; Rückgabe räumt auf. */
  onSilence(track: MediaStreamTrack | undefined, done: () => void): () => void;
  transcribe(audio: Blob): Promise<{ text: string; engine: string; latencyMs: number }>;
}

export interface SttModePort<Modus> {
  liesstModus(): Modus;
  setzeModus(modus: Modus): Modus;
  subscribeSttModus(fn: () => void): () => void;
}

export interface SttPastePort {
  installFocusTracker(): () => void;
  pasteTranscript(text: string, opts?: PasteOptions): Promise<PasteResult>;
  replaceOrPasteTranscript(oldText: string, newText: string, opts?: PasteOptions): Promise<{ mode: "replace" | "append"; where: PasteResult }>;
}

/** Sprachnachrichten auf dem Gerät (shared/session/stt-replay). */
export interface SttReplayStore {
  saveRecording(input: { blob: Blob; mime: string; seconds: number; text?: string; engine?: string; failed?: boolean; reason?: string }): Promise<unknown>;
  getRecording(id: ReplaySummary["id"]): Promise<{ blob: Blob; text?: string } | null | undefined>;
  dropRecording(id: ReplaySummary["id"]): Promise<unknown>;
}
