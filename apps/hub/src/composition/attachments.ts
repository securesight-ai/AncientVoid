import { extractText } from "../features/attachments/infrastructure/extract.ts";
import type { ExtractOptions } from "@ancientvoid/contracts";
import {
  createAttachmentsFeature,
  defaultAttachmentsIo,
  type AttachmentsIo,
} from "../features/attachments/index.ts";
import type { AttachmentApi } from "../features/attachments/application/api.ts";
import type { AttachmentDb } from "../features/attachments/application/ports.ts";

/**
 * EPIC-P106 T106.58 (Weg B1, ADR-0146): die Instanz der Anhangsablage besitzt die Composition.
 * Datenbankgriff, Ablageordner und die Frage, welcher Extraktor laufen darf, kommen von außen;
 * das Feature selbst sieht weder `HubDatabase` noch die Einstellungs-Tabelle des Hubs.
 * Die Textgewinnung bleibt Kernwerkzeug (poppler, tesseract, Gemini) und wird als Näht gereicht.
 * EPIC-P112 T112.33: I/O hinter AttachmentsIo; Production: defaultAttachmentsIo().
 */
export interface AttachmentsWiring {
  db: AttachmentDb;
  /** Ordner der Ablage unter dem Datenverzeichnis des Hubs. */
  dataDir: string;
  /** Welcher Extraktor laufen darf (Gemini-Schlüssel, tesseract-Sprachen) — je Abruf neu gelesen. */
  extractOptions: () => ExtractOptions;
  /** Tests können den Port überschreiben; Production: defaultAttachmentsIo(). */
  io?: AttachmentsIo;
}

export function wireAttachments(wiring: AttachmentsWiring): AttachmentApi {
  return createAttachmentsFeature({
    db: wiring.db,
    dataDir: wiring.dataDir,
    extractOptions: wiring.extractOptions,
    extractor: { extractText },
    io: wiring.io ?? defaultAttachmentsIo(),
  }).api;
}
