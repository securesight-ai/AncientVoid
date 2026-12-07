/**
 * EPIC-P106 T106.58: öffentliche Tür der Anhangsablage. Datenbankgriff, Ablageordner und die
 * Frage, welcher Modell-Extractor laufen darf, kommen von außen (Weg B1) — das Feature kennt
 * weder `HubDatabase` noch die Einstellungs-Tabelle des Hubs.
 */
import { AttachmentStore } from "./infrastructure/attachment.store.ts";

import type { AttachmentApi } from "./application/api.ts";
import type { AttachmentDb } from "./application/ports.ts";
import type { TextExtractor } from "./application/ports.ts";
import type { ExtractOptions } from "@ancientvoid/contracts";


/** Genau ein Pflicht-Parameter (D4): alles, was das Feature braucht, kommt aus diesem einen Objekt. */
export interface AttachmentPorts {
  db: AttachmentDb;
  /** Ordner der Ablage unter `dataDir` — die Composition besitzt ihn. */
  dataDir: string;
  /** Welcher Extraktor laufen darf (Gemini-Schlüssel), je Abruf neu gelesen. */
  extractOptions: () => ExtractOptions;
  /** Die Textgewinnung selbst — sie gehört dem Kern, hier als Näht (kein Kern-Import im Feature). */
  extractor: TextExtractor;
}

export interface AttachmentsFeature {
  api: AttachmentApi;
}

export function createAttachmentsFeature(ports: AttachmentPorts): AttachmentsFeature {
  return {
    api: new AttachmentStore(ports.db, ports.dataDir, ports.extractOptions, ports.extractor),
  };
}
