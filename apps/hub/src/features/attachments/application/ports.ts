import type { AttachmentKind, Extracted, ExtractOptions } from "@ancientvoid/contracts";

/**
 * EPIC-P106 T106.58: die Nähte des Attachments-Features. Die Datenbankeinträge der hub-eigenen
 * Ablage hält die Composition (Weg B1, ADR-0146); das Feature kennt nur diesen schmalen Griff —
 * kein Import aus `@ancientvoid/core` (Regel 3).
 * EPIC-P112 T112.33: Datei-I/O hinter AttachmentsIo — presentation kennt nur diesen Griff.
 */
interface AttachmentStatement {
  run(...params: unknown[]): { changes: number | bigint };
  get(...params: unknown[]): unknown;
  all(...params: unknown[]): unknown[];
}

export interface AttachmentDb {
  prepare(sql: string): AttachmentStatement;
}

/**
 * Der Extraktor wohnt im Kern (Werkzeuge, Gemini) — das Feature fragt ihn über diese Näht.
 * Die Formen kommen aus den Contracts, weil beide Häuser sie teilen.
 */
export interface TextExtractor {
  extractText(kind: AttachmentKind, file: string, name: string, mimeType: string, opts: ExtractOptions): Promise<Extracted>;
}

/** Die Einstellungen, die die Attachments-Fläche braucht (get/set plus Gemini-Freigabe). */
export interface GeminiSettings {
  get(key: string): string | null;
  set(key: string, value: string | null): void;
  gemini(): { apiKey: string; model: string } | undefined;
  geminiModel(): string;
}

/** Die Mime-Rate gehört dem Datei-Betrachter; die Routes bekommen sie als Näht. */
export interface MimeGuess {
  (path: string): { mime: string };
}

/**
 * Hafen für Raw-Streams, Stat und lokale Bildbytes —
 * application/presentation kennen nur diesen Griff; infrastructure bindet node:*.
 */
export interface AttachmentsIo {
  /** Byte-Bereich einer Datei als Strom (Content-Download, Range). */
  openByteRange(path: string, start: number, end: number): { readonly readable: NodeJS.ReadableStream };
  realpath(path: string): Promise<string>;
  stat(path: string): Promise<{ isFile(): boolean; size: number }>;
  readFile(path: string): Promise<Buffer>;
}
