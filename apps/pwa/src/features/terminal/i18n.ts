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
  "terminal.as_text": "Als Text",
  "terminal.as_text_empty": "Noch keine Ausgabe.",
  "terminal.as_text_hint": "Verlauf als markierbaren Text öffnen",
  "terminal.as_text_title": "Ausgabe als Text",
  "terminal.clipboard_denied":
    "Zwischenablage nicht lesbar — der Browser hat den Zugriff verweigert.",
  "terminal.clipboard_unsupported":
    "Dieser Browser kann die Zwischenablage nicht lesen (kein HTTPS oder alte Version).",
  "terminal.copied": "Kopiert",
  "terminal.copy": "Kopieren",
  "terminal.copy_all": "Alles kopieren",
  "terminal.copy_empty": "Nichts markiert.",
  "terminal.copy_failed":
    "Nicht kopiert, der Browser hat es abgelehnt. Der Text liegt in der Ablage der App.",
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
  "terminal.open_files": "Dateien",
  "terminal.open_files_hint": "Projektbaum neben dem Terminal öffnen",
  "terminal.paste": "Einfügen",
  "terminal.paste_line": "1 Zeile",
  "terminal.paste_lines": "{n} Zeilen",
  "terminal.paste_no_enter":
    "Der Text landet in der Eingabe. Ausgeführt wird er erst mit deiner Eingabetaste.",
  "terminal.paste_offline": "Keine Verbindung. Dein Text bleibt hier, gesendet wurde nichts.",
  "terminal.paste_retarget": "Für {target} übernehmen",
  "terminal.paste_target": "Ziel: {target}",
  "terminal.paste_target_changed":
    "Die Verbindung hat gewechselt. Dein Text bleibt hier, gesendet wurde nichts.",
  "terminal.paste_text": "Einzufügender Text",
  "terminal.paste_title": "Mehrere Zeilen einfügen?",
  "terminal.paste_too_long":
    "Zu viel Text zum Einfügen (höchstens {max} Zeichen). Lege ihn als Datei ab.",
  "terminal.paste_unsafe":
    "Dieses Programm nimmt mehrere Zeilen nicht gesammelt an und würde jede sofort ausführen. Kürze auf eine Zeile.",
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
  "terminal.as_text": "As text",
  "terminal.as_text_empty": "No output yet.",
  "terminal.as_text_hint": "Open the history as selectable text",
  "terminal.as_text_title": "Output as text",
  "terminal.clipboard_denied": "Clipboard unreadable — the browser denied access.",
  "terminal.clipboard_unsupported":
    "This browser cannot read the clipboard (no HTTPS or too old).",
  "terminal.copied": "Copied",
  "terminal.copy": "Copy",
  "terminal.copy_all": "Copy all",
  "terminal.copy_empty": "Nothing selected.",
  "terminal.copy_failed":
    "Not copied, the browser refused. The text is in the app's clipboard shelf.",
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
  "terminal.open_files": "Files",
  "terminal.open_files_hint": "Open the project tree next to the terminal",
  "terminal.paste": "Paste",
  "terminal.paste_line": "1 line",
  "terminal.paste_lines": "{n} lines",
  "terminal.paste_no_enter":
    "The text lands in the prompt. It only runs when you press Enter.",
  "terminal.paste_offline": "Not connected. Your text stays here, nothing was sent.",
  "terminal.paste_retarget": "Use for {target}",
  "terminal.paste_target": "Target: {target}",
  "terminal.paste_target_changed":
    "The connection changed. Your text stays here, nothing was sent.",
  "terminal.paste_text": "Text to paste",
  "terminal.paste_title": "Paste several lines?",
  "terminal.paste_too_long":
    "Too much text to paste ({max} characters at most). Save it as a file instead.",
  "terminal.paste_unsafe":
    "This program cannot take several lines at once and would run each one immediately. Reduce it to one line.",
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
