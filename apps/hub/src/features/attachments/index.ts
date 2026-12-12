/**
 * EPIC-P106 T106.58: öffentliche Tür der Anhangsablage. Datenbankgriff, Ablageordner und die
 * Frage, welcher Modell-Extractor laufen darf, kommen von außen (Weg B1) — das Feature kennt
 * weder `HubDatabase` noch die Einstellungs-Tabelle des Hubs.
 * EPIC-P112 T112.33: AttachmentsIo-Defaults (node:* hinter Ports); presentation ohne I/O.
 */
import { setAttachmentsIoDefaults } from "./application/io-defaults.ts";
import type { AttachmentApi } from "./application/api.ts";
import type { AttachmentDb, AttachmentsIo, TextExtractor } from "./application/ports.ts";
import { AttachmentStore } from "./infrastructure/attachment.store.ts";
import { createNodeAttachmentsIo } from "./infrastructure/node-io.ts";
import { registerAttachmentRoutes } from "./presentation/attachments.routes.ts";
import { registerLocalFileRoutes } from "./presentation/local-files.routes.ts";
import type { ExtractOptions } from "@ancientvoid/contracts";

/** Feature-Tür bindet node:*-Defaults, bevor Module ohne explizite Ports laufen. */
export function defaultAttachmentsIo(): AttachmentsIo {
  return createNodeAttachmentsIo();
}

setAttachmentsIoDefaults(defaultAttachmentsIo());

/** Genau ein Pflicht-Parameter (D4): alles, was das Feature braucht, kommt aus diesem einen Objekt. */
export interface AttachmentPorts {
  db: AttachmentDb;
  /** Ordner der Ablage unter `dataDir` — die Composition besitzt ihn. */
  dataDir: string;
  /** Welcher Extraktor laufen darf (Gemini-Schlüssel), je Abruf neu gelesen. */
  extractOptions: () => ExtractOptions;
  /** Die Textgewinnung selbst — sie gehört dem Kern, hier als Näht (kein Kern-Import im Feature). */
  extractor: TextExtractor;
  /** Datei-I/O — infrastructure liefert `createNodeAttachmentsIo()`. */
  io: AttachmentsIo;
}

export interface AttachmentsFeature {
  api: AttachmentApi;
}

export function createAttachmentsFeature(ports: AttachmentPorts): AttachmentsFeature {
  setAttachmentsIoDefaults(ports.io);
  return {
    api: new AttachmentStore(ports.db, ports.dataDir, ports.extractOptions, ports.extractor),
  };
}

export type { AttachmentsIo } from "./application/ports.ts";
export { registerAttachmentRoutes, registerLocalFileRoutes };
