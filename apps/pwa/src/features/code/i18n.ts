/**
 * Feature-Texte Code — generiert (EPIC-P112 T112.60 / R6, T112.104).
 * Quelle: scripts/i18n-catalog/features.json — nicht von Hand pflegen.
 * tCode(key): Schlüssel geprüft vom Compiler. tCodeDynamic(key): zur Laufzeit gebildete
 * Schlüssel, nur im Namensraum des Eigentümers. Gemeinsame Texte (common) bleiben bei shared `t`.
 */
// shared `t` gereicht: eine Importzeile für eigene und gemeinsame Texte.
import { translate, t, type I18nParams } from "../../shared/i18n/index.ts";
export { t };

const de = {
  "code.back_search": "← Suche",
  "code.binary_file": "Binärdatei — wird nicht angezeigt.",
  "code.changed_session": "In dieser Session geändert: +",
  "code.definition": "Definition",
  "code.file_too_big": "Datei größer als 1 MB — nur der Anfang ist geladen.",
  "code.filter_commands": "Befehle filtern",
  "code.filter_commands_a": "Befehle filtern …",
  "code.forward_diff": "→ Diff",
  "code.hits_refine": "Treffer — genauer suchen.",
  "code.lines": "Zeilen",
  "code.lines_after": "Zeilen danach",
  "code.lines_before": "Zeilen davor",
  "code.more_than": "Mehr als",
  "code.no_hits": "Keine Treffer.",
  "code.no_matching_commands": "Keine passenden Befehle.",
  "code.open_in_browser": "Im Browser öffnen",
  "code.search_code": "Code durchsuchen",
  "code.stop": "Stoppen",
  "code.symbol": "Symbol",
  "code.text": "Text",
  "code.typed_commands": "Aus dem Chat getippt",
} as const;

const en: Record<keyof typeof de, string> = {
  "code.back_search": "← Search",
  "code.binary_file": "Binary file — not displayed.",
  "code.changed_session": "Changed in this session: +",
  "code.definition": "Definition",
  "code.file_too_big": "File larger than 1 MB — only the beginning is loaded.",
  "code.filter_commands": "Filter commands",
  "code.filter_commands_a": "Filter commands…",
  "code.forward_diff": "→ Diff",
  "code.hits_refine": "hits — search more narrowly.",
  "code.lines": "Lines",
  "code.lines_after": "Lines after",
  "code.lines_before": "Lines before",
  "code.more_than": "More than ",
  "code.no_hits": "No hits.",
  "code.no_matching_commands": "No matching commands.",
  "code.open_in_browser": "Open in browser",
  "code.search_code": "Search code",
  "code.stop": "Stop",
  "code.symbol": "Symbol",
  "code.text": "Text",
  "code.typed_commands": "Typed in the chat",
};

const catalogs = { de, en };

export type CodeI18nKey = keyof typeof de;
export type CodeI18nPattern = `code.${string}`;

export function tCode(key: CodeI18nKey, params?: I18nParams): string {
  return translate(catalogs, key, params);
}

export function tCodeDynamic(key: CodeI18nPattern, params?: I18nParams): string {
  return translate(catalogs, key, params);
}
