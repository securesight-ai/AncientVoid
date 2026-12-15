/**
 * Feature-Texte Clipboard — generiert (EPIC-P112 T112.60 / R6, T112.104).
 * Quelle: scripts/i18n-catalog/features.json — nicht von Hand pflegen.
 * tClipboard(key): Schlüssel geprüft vom Compiler. tClipboardDynamic(key): zur Laufzeit gebildete
 * Schlüssel, nur im Namensraum des Eigentümers. Gemeinsame Texte (common) bleiben bei shared `t`.
 */
// shared `t` gereicht: eine Importzeile für eigene und gemeinsame Texte.
import { translate, t, type I18nParams } from "../../shared/i18n/index.ts";
export { t };

const de = {
  "clipboard.attach": "anhängen",
  "clipboard.clipboard_shelf": "Zwischenablage-Ablage",
  "clipboard.close": "schließen",
  "clipboard.device_only":
    "Nur auf diesem Gerät in diesem Browser — die Ablage geht nie zum Hub. Sichtbar sind",
  "clipboard.fetched": "× geholt",
  "clipboard.images_separate":
    "; Bilder liegen getrennt (zwölf Stück, höchstens 24 MB), Sprachnachrichten ebenso (drei neueste, höchstens 12 MB).",
  "clipboard.import_other_apps": "aus anderen Apps übernehmen",
  "clipboard.levels_until": "Stufen, gemerkt bis",
  "clipboard.newest_first": "· neueste zuerst",
  "clipboard.paste": "Einfügen",
  "clipboard.remove": "entfernen",
  "clipboard.shelf": "Ablage",
  "clipboard.shelf_empty":
    "Noch nichts abgelegt. Was die App kopiert — Diktat, Markierung, Befehl, Eintrag — liegt eine Stufe tiefer hier; beim Wiederkommen kommt auch extern Kopiertes herein (Text und Screenshot). Token bleiben draußen.",
  "clipboard.tap_asks": "Erstmal tippen fragt nach, nochmal tippen leert",
  "clipboard.to_clipboard": "in die Zwischenablage",
  "clipboard.truncated": "gekürzt",
} as const;

const en: Record<keyof typeof de, string> = {
  "clipboard.attach": "attach",
  "clipboard.clipboard_shelf": "Clipboard shelf",
  "clipboard.close": "close",
  "clipboard.device_only":
    "Only on this device in this browser — the shelf never goes to the hub. Visible are ",
  "clipboard.fetched": "× fetched",
  "clipboard.images_separate":
    "; images are kept separately (twelve items, at most 24 MB), voice messages likewise (three newest, at most 12 MB)",
  "clipboard.import_other_apps": "import from other apps",
  "clipboard.levels_until": "levels, remembered until ",
  "clipboard.newest_first": "· newest first",
  "clipboard.paste": "Paste",
  "clipboard.remove": "remove",
  "clipboard.shelf": "Shelf",
  "clipboard.shelf_empty":
    "Nothing shelved yet. What the app copies — dictation, mark, command, entry — sits one level down here; when you return, externally copied content arrives too (text and screenshot). Tokens stay out.",
  "clipboard.tap_asks": "First tap asks, second tap clears",
  "clipboard.to_clipboard": "to the clipboard",
  "clipboard.truncated": "truncated",
};

const catalogs = { de, en };

export type ClipboardI18nKey = keyof typeof de;
export type ClipboardI18nPattern = `clipboard.${string}`;

export function tClipboard(key: ClipboardI18nKey, params?: I18nParams): string {
  return translate(catalogs, key, params);
}

export function tClipboardDynamic(key: ClipboardI18nPattern, params?: I18nParams): string {
  return translate(catalogs, key, params);
}
