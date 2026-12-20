/** Port-Typen für media (T112.91). */
import type { AttachmentRecord, MediaJob, MediaResult, MediaTab, PlayerPasteRecord, PlayerSource, PlayerStateResponse } from "@ancientvoid/contracts";

/** Antwort von `GET /api/media`: was dieser Hub lokal kann. */
export interface MediaInfo {
  available: boolean;
  tools: { ytDlp: boolean; ffmpeg: boolean };
  stt: boolean;
  summary: boolean;
  vision: boolean;
  gemini: boolean;
  limits: { maxBytes: number };
}

/** Die Player-Brücke: Registry, Status, Befehle, Paste-Verlauf und die SSE-Kanäle. */
export interface PlayerApiPort {
  tabs(): Promise<MediaTab[]>;
  status(): Promise<PlayerStateResponse>;
  call(op: string, params?: Record<string, unknown>): Promise<{ ok: boolean; result?: unknown }>;
  playSource(source: PlayerSource): Promise<{ ok: boolean }>;
  paste(url: string): Promise<{ ok: boolean; record: PlayerPasteRecord }>;
  pastes(): Promise<PlayerPasteRecord[]>;
  /** Player-Ereignisse (SSE); gibt die Abmeldung zurück. Ohne SSE-Unterstützung ein No-op. */
  onEvents(listener: () => void): () => void;
  /** Visualizer-Bänder (SSE, nur bei Bedarf); gibt die Abmeldung zurück. */
  onVisstream(listener: (data: string) => void): () => void;
}

/** Video-Analyse: Aufträge, Ergebnis, Schlüsselbild und der Anhang, der daraus wird. */
export interface MediaApiPort {
  info(): Promise<MediaInfo>;
  jobs(): Promise<MediaJob[]>;
  result(id: string): Promise<MediaResult>;
  create(body: { url: string; allowCloud: boolean; language: string }): Promise<MediaJob>;
  upload(file: File, allowCloud: boolean, language: string): Promise<MediaJob>;
  cancel(id: string): Promise<MediaJob>;
  remove(id: string): Promise<{ ok: boolean }>;
  frameUrl(id: string, file: string): Promise<string>;
  attachment(id: string): Promise<AttachmentRecord>;
}

/** Legt ein Ergebnis für eine Session ab (`target` = "new" oder eine Session-ID). */
export type HandOver = (target: string, attachment: AttachmentRecord) => void;
