/**
 * Feature-Texte Commands — generiert (EPIC-P112 T112.60 / R6, T112.104).
 * Quelle: scripts/i18n-catalog/features.json — nicht von Hand pflegen.
 * tCommands(key): Schlüssel geprüft vom Compiler. tCommandsDynamic(key): zur Laufzeit gebildete
 * Schlüssel, nur im Namensraum des Eigentümers. Gemeinsame Texte (common) bleiben bei shared `t`.
 */
// shared `t` gereicht: eine Importzeile für eigene und gemeinsame Texte.
import { translate, t, type I18nParams } from "../../shared/i18n/index.ts";
export { t };

const de = {
  "commands.add_as_command": "als Auftrag eintragen",
  "commands.after": "Nachher",
  "commands.before": "Vorher",
  "commands.change": "ändert",
  "commands.commandpalette": "Auftrag",
  "commands.destructive": "zerstörerisch",
  "commands.empty_paren": "(leer)",
  "commands.enter_runs": "Enter führt aus, Esc verwirft.",
  "commands.failed_fallback": "fehlgeschlagen",
  "commands.field_not_open": "Das Feld ist hier nicht offen.",
  "commands.filtered": "gefiltert",
  "commands.jump_to": "Springen zu",
  "commands.kind_befehl": "Befehl",
  "commands.kind_dateien": "Dateien",
  "commands.kind_projekt": "Projekt",
  "commands.kind_quelle": "Quelle",
  "commands.kind_session": "Session",
  "commands.kind_statusnotiz": "Statusnotiz",
  "commands.kind_werkzeug": "Werkzeug",
  "commands.listening": "Ich höre zu. Sag einen Befehl. Esc bricht ab.",
  "commands.new_session_here": "Neue Session hier",
  "commands.none_open": "keins offen",
  "commands.not_here":
    "Das geht hier gerade nicht. Fenster, Liste und Layout gibt es ab Tabletbreite, weitere Bildschirme ab 1280 px.",
  "commands.open": "öffnen",
  "commands.open_session": "offene Session",
  "commands.opened": "geöffnet",
  "commands.own_note_device": "eigene Arbeitsnotiz (dieses Gerät)",
  "commands.palette_hint":
    "Springen oder Auftrag — z. B. „Einstellungen“, „Zeig wartende Sessions“",
  "commands.plan_btn": "Planen",
  "commands.plan_failed": "Planen fehlgeschlagen",
  "commands.read": "liest",
  "commands.recognizing": "Ich erkenne den Satz …",
  "commands.registered": "eingetragen",
  "commands.registered_not_sent": "eingetragen — nicht gesendet",
  "commands.search_files": "„{q}“ in den Dateien suchen",
  "commands.searched": "gesucht",
  "commands.speak": "Befehl sprechen",
  "commands.speak_stop": "Fertig gesprochen",
  "commands.target_verified": "· Ziel vor dem Ausführen geprüft",
  "commands.text_field": "Feld für Textbearbeitung:",
  "commands.tr_correct": "korrigiert",
  "commands.tr_de": "übersetzt (Deutsch)",
  "commands.tr_edit": "bearbeitet",
  "commands.tr_en": "übersetzt (Englisch)",
  "commands.tr_improve": "verbessert",
  "commands.tr_shorten": "gekürzt",
  "commands.understood_model": "verstanden vom lokalen Modell",
  "commands.understood_rule": "verstanden per Regel",
  "commands.view_source": "Quelle ansehen",
  "commands.voice_order": "Auftrag in Worten",
} as const;

const en: Record<keyof typeof de, string> = {
  "commands.add_as_command": "add as command",
  "commands.after": "After",
  "commands.before": "Before",
  "commands.change": "changes",
  "commands.commandpalette": "Command",
  "commands.destructive": "destructive",
  "commands.empty_paren": "(empty)",
  "commands.enter_runs": "Enter runs it, Esc discards it.",
  "commands.failed_fallback": "failed",
  "commands.field_not_open": "The field is not open here.",
  "commands.filtered": "filtered",
  "commands.jump_to": "Jump to",
  "commands.kind_befehl": "Command",
  "commands.kind_dateien": "Files",
  "commands.kind_projekt": "Project",
  "commands.kind_quelle": "Source",
  "commands.kind_session": "Session",
  "commands.kind_statusnotiz": "Status note",
  "commands.kind_werkzeug": "Tool",
  "commands.listening": "Listening. Say a command. Esc cancels.",
  "commands.new_session_here": "new session here",
  "commands.none_open": "none open",
  "commands.not_here":
    "Not available here. Windows, list and layout need tablet width, further screens 1280 px.",
  "commands.open": "open",
  "commands.open_session": "open session",
  "commands.opened": "opened",
  "commands.own_note_device": "own work note (this device)",
  "commands.palette_hint": "Jump or command — e.g. “Settings”, “Show waiting sessions”",
  "commands.plan_btn": "Plan",
  "commands.plan_failed": "Planning failed",
  "commands.read": "reads",
  "commands.recognizing": "Recognising …",
  "commands.registered": "registered",
  "commands.registered_not_sent": "registered — not sent",
  "commands.search_files": "Search files for “{q}”",
  "commands.searched": "searched",
  "commands.speak": "Speak a command",
  "commands.speak_stop": "Done speaking",
  "commands.target_verified": "· target verified before executing",
  "commands.text_field": "Field for text editing: ",
  "commands.tr_correct": "corrects",
  "commands.tr_de": "translates (German)",
  "commands.tr_edit": "edited",
  "commands.tr_en": "translates (English)",
  "commands.tr_improve": "improves",
  "commands.tr_shorten": "shortens",
  "commands.understood_model": "understood by the local model",
  "commands.understood_rule": "understood by rule",
  "commands.view_source": "view source",
  "commands.voice_order": "Voice command",
};

const catalogs = { de, en };

export type CommandsI18nKey = keyof typeof de;
export type CommandsI18nPattern = `commands.${string}`;

export function tCommands(key: CommandsI18nKey, params?: I18nParams): string {
  return translate(catalogs, key, params);
}

export function tCommandsDynamic(key: CommandsI18nPattern, params?: I18nParams): string {
  return translate(catalogs, key, params);
}
