/**
 * Feature-Texte Terminal — generiert (EPIC-P112 T112.60 / R6, T112.104).
 * Quelle: scripts/i18n-catalog/features.json — nicht von Hand pflegen.
 * tTerminal(key): Schlüssel geprüft vom Compiler. tTerminalDynamic(key): zur Laufzeit gebildete
 * Schlüssel, nur im Namensraum des Eigentümers. Gemeinsame Texte (common) bleiben bei shared `t`.
 */
// shared `t` gereicht: eine Importzeile für eigene und gemeinsame Texte.
import { translate, t, type I18nParams } from "../../shared/i18n/index.ts";
export { t };

const de = {
  "terminal.clipboard_denied":
    "Zwischenablage nicht lesbar — der Browser hat den Zugriff verweigert.",
  "terminal.clipboard_unsupported":
    "Dieser Browser kann die Zwischenablage nicht lesen (kein HTTPS oder alte Version).",
  "terminal.copy": "Kopieren",
  "terminal.copy_empty": "Nichts markiert.",
  "terminal.copy_shortcut": "Strg+Umschalt+C",
  "terminal.copy_shortcut_mac": "⌘⇧C",
  "terminal.jump_latest": "Zur neuesten Ausgabe",
  "terminal.key_alt": "Alt (gilt für die nächste Taste)",
  "terminal.key_ctrl": "Strg (gilt für die nächste Taste)",
  "terminal.key_down": "Pfeil runter",
  "terminal.key_enter": "Eingabetaste",
  "terminal.key_left": "Pfeil links",
  "terminal.key_right": "Pfeil rechts",
  "terminal.key_up": "Pfeil hoch",
  "terminal.keys_row": "Terminal-Tasten",
  "terminal.load_failed":
    "Terminal konnte nicht geladen werden. Prüfe die Verbindung und lade die Seite neu.",
  "terminal.no_targets":
    "Keine Terminal-Ziele. In hub.config.json unter terminals z. B. { \"id\": \"evo\", \"label\": \"evox2\", \"ssh\": \"evo\" } eintragen (ADR-0087).",
  "terminal.no_targets2": "Keine Ziele",
  "terminal.paste": "Einfügen",
  "terminal.quit": "Beenden",
  "terminal.reload": "Seite neu laden",
  "terminal.search": "Im Verlauf suchen",
  "terminal.search_close": "Suche schließen",
  "terminal.search_missing": "Kein Treffer im Terminalverlauf",
  "terminal.search_next": "Nächster Treffer",
  "terminal.search_previous": "Vorheriger Treffer",
  "terminal.select_mode": "Markieren",
  "terminal.select_mode_hint":
    "Im Terminal ziehen, um Text zu markieren (Scrollen ist dabei aus). Erneut tippen beendet den Modus.",
  "terminal.terminal_target": "Terminal-Ziel",
} as const;

const en: Record<keyof typeof de, string> = {
  "terminal.clipboard_denied": "Clipboard unreadable — the browser denied access.",
  "terminal.clipboard_unsupported":
    "This browser cannot read the clipboard (no HTTPS or too old).",
  "terminal.copy": "Copy",
  "terminal.copy_empty": "Nothing selected.",
  "terminal.copy_shortcut": "Ctrl+Shift+C",
  "terminal.copy_shortcut_mac": "⌘⇧C",
  "terminal.jump_latest": "Jump to latest output",
  "terminal.key_alt": "Alt (applies to the next key)",
  "terminal.key_ctrl": "Ctrl (applies to the next key)",
  "terminal.key_down": "Arrow down",
  "terminal.key_enter": "Enter",
  "terminal.key_left": "Arrow left",
  "terminal.key_right": "Arrow right",
  "terminal.key_up": "Arrow up",
  "terminal.keys_row": "Terminal keys",
  "terminal.load_failed":
    "Could not load the terminal. Check your connection and reload the page.",
  "terminal.no_targets":
    "No terminal targets. Add one in hub.config.json under terminals, e.g. { \"id\": \"evo\", \"label\": \"evox2\", \"ssh\": \"evo\" } (ADR-0087).",
  "terminal.no_targets2": "No targets",
  "terminal.paste": "Paste",
  "terminal.quit": "Quit",
  "terminal.reload": "Reload page",
  "terminal.search": "Search terminal history",
  "terminal.search_close": "Close search",
  "terminal.search_missing": "No match in terminal history",
  "terminal.search_next": "Next match",
  "terminal.search_previous": "Previous match",
  "terminal.select_mode": "Select",
  "terminal.select_mode_hint":
    "Drag across the terminal to select text (scrolling is off meanwhile). Tap again to leave.",
  "terminal.terminal_target": "Terminal target",
};

const catalogs = { de, en };

export type TerminalI18nKey = keyof typeof de;
export type TerminalI18nPattern = `terminal.${string}`;

export function tTerminal(key: TerminalI18nKey, params?: I18nParams): string {
  return translate(catalogs, key, params);
}

export function tTerminalDynamic(key: TerminalI18nPattern, params?: I18nParams): string {
  return translate(catalogs, key, params);
}
