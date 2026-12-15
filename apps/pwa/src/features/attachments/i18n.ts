/**
 * Feature-Texte Attachments — generiert (EPIC-P112 T112.60 / R6, T112.104).
 * Quelle: scripts/i18n-catalog/features.json — nicht von Hand pflegen.
 * tAttachments(key): Schlüssel geprüft vom Compiler. tAttachmentsDynamic(key): zur Laufzeit gebildete
 * Schlüssel, nur im Namensraum des Eigentümers. Gemeinsame Texte (common) bleiben bei shared `t`.
 */
// shared `t` gereicht: eine Importzeile für eigene und gemeinsame Texte.
import { translate, t, type I18nParams } from "../../shared/i18n/index.ts";
export { t };

const de = {
  "attachments.add_attachment": "Anhang hinzufügen",
  "attachments.attach_files": "Dateien anhängen",
  "attachments.attach_files_images": "Dateien oder Bilder anhängen",
  "attachments.download": "herunterladen",
  "attachments.image_failed": "Bild konnte nicht geladen werden",
  "attachments.open_image": "Bild öffnen",
} as const;

const en: Record<keyof typeof de, string> = {
  "attachments.add_attachment": "Add attachment",
  "attachments.attach_files": "Attach files",
  "attachments.attach_files_images": "Attach files or images",
  "attachments.download": "download",
  "attachments.image_failed": "Could not load the image",
  "attachments.open_image": "Open image",
};

const catalogs = { de, en };

export type AttachmentsI18nKey = keyof typeof de;
export type AttachmentsI18nPattern = `attachments.${string}`;

export function tAttachments(key: AttachmentsI18nKey, params?: I18nParams): string {
  return translate(catalogs, key, params);
}

export function tAttachmentsDynamic(key: AttachmentsI18nPattern, params?: I18nParams): string {
  return translate(catalogs, key, params);
}
