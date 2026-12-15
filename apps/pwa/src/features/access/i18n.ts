/**
 * Feature-Texte Access — generiert (EPIC-P112 T112.60 / R6, T112.104).
 * Quelle: scripts/i18n-catalog/features.json — nicht von Hand pflegen.
 * tAccess(key): Schlüssel geprüft vom Compiler. tAccessDynamic(key): zur Laufzeit gebildete
 * Schlüssel, nur im Namensraum des Eigentümers. Gemeinsame Texte (common) bleiben bei shared `t`.
 */
// shared `t` gereicht: eine Importzeile für eigene und gemeinsame Texte.
import { translate, t, type I18nParams } from "../../shared/i18n/index.ts";
export { t };

const de = {
  "access.broker_docker":
    "Das Konto des Hubs ist in der Gruppe docker: Es ist damit root und kann auch die Werte des Vermittlers lesen.",
  "access.broker_file_hint": "Werte trägst du am Rechner ein: sudo av-zugang-edit secrets",
  "access.broker_not_ready": "nicht bereit",
  "access.broker_rules": "Was Agenten benutzen können",
  "access.broker_rules_hint": "Regeln änderst du mit: sudo av-zugang-edit rules",
  "access.broker_rules_none": "Noch keine Regeln.",
  "access.broker_unmoved": "Noch in der alten Datei (für Agenten lesbar)",
  "access.broker_unreachable":
    "Der Vermittler antwortet nicht. Seine Zugänge scheitern, bis er wieder läuft.",
  "access.copy_path": "Pfad kopieren",
  "access.file": "Zugangsdatei",
  "access.file_hint":
    "Hier trägst du Passwörter und Schlüssel von Hand ein, je Zeile NAME=wert.",
  "access.found": "Gefunden auf diesem Rechner",
  "access.held_back": "Nicht senden",
  "access.held_body":
    "Deine Nachricht enthält ein Geheimnis. Nichts wurde gespeichert oder zugestellt. Trage den Wert unter {names} in diese Datei ein und schreib nur den Namen:",
  "access.held_send": "Trotzdem senden",
  "access.held_title": "Angehalten",
  "access.incomplete": "Der letzte Lauf war unvollständig — es kann etwas fehlen.",
  "access.kind_auth_file": "Anmeldedatei",
  "access.kind_env_file": "Datei mit Zugängen",
  "access.kind_ssh_host": "SSH-Hosts",
  "access.kind_ssh_key": "Privater Schlüssel",
  "access.last_run": "Zuletzt geprüft: {when}",
  "access.limit_broker":
    "Der Vermittler verwahrt die Werte. Agenten können sie nutzen, aber nicht lesen.",
  "access.limit_broker_open":
    "Der Vermittler läuft, aber noch können Agenten Werte lesen. Der Grund steht hier.",
  "access.limit_stage1":
    "Stufe 1: Agenten laufen unter demselben Konto und können die Datei lesen. Geschützt ist nur gegen versehentliches Zeigen.",
  "access.more": "{n} weitere anzeigen",
  "access.names": "Hinterlegte Namen",
  "access.names_none": "Noch keine Einträge.",
  "access.never_run": "Noch nicht geprüft.",
  "access.off": "Auf diesem Hub nicht eingeschaltet.",
  "access.open_notices": "Offene Hinweise",
  "access.problem_bad_line": "Zeile {line} ist kein NAME=wert.",
  "access.problem_not_a_file": "Der Pfad ist keine Datei.",
  "access.problem_open_mode": "Rechte {mode}: andere Konten können mitlesen. Setze 600.",
  "access.problem_too_large": "Die Datei ist zu groß und wird nicht gelesen.",
  "access.problem_too_short": "{name} ist zu kurz, um zuverlässig geschwärzt zu werden.",
  "access.problem_unreadable": "Die Datei ist nicht lesbar.",
  "access.scan_now": "Jetzt prüfen",
  "access.title": "Zugänge",
  "access.warn_no_passphrase": "ohne Passphrase",
  "access.warn_open_mode": "Rechte {mode}: für andere lesbar",
} as const;

const en: Record<keyof typeof de, string> = {
  "access.broker_docker":
    "The hub's account is in the docker group: that makes it root, able to read the broker's values too.",
  "access.broker_file_hint": "Enter values on the machine: sudo av-zugang-edit secrets",
  "access.broker_not_ready": "not ready",
  "access.broker_rules": "What agents can use",
  "access.broker_rules_hint": "Change the rules with: sudo av-zugang-edit rules",
  "access.broker_rules_none": "No rules yet.",
  "access.broker_unmoved": "Still in the old file (agents can read it)",
  "access.broker_unreachable":
    "The broker does not answer. Its accesses fail until it runs again.",
  "access.copy_path": "Copy path",
  "access.file": "Secrets file",
  "access.file_hint": "Enter passwords and keys here by hand, one NAME=value per line.",
  "access.found": "Found on this machine",
  "access.held_back": "Do not send",
  "access.held_body":
    "Your message contains a secret. Nothing was stored or delivered. Enter the value into this file as {names} and write only the name:",
  "access.held_send": "Send anyway",
  "access.held_title": "Held back",
  "access.incomplete": "The last run was incomplete — something may be missing.",
  "access.kind_auth_file": "Login file",
  "access.kind_env_file": "File with credentials",
  "access.kind_ssh_host": "SSH hosts",
  "access.kind_ssh_key": "Private key",
  "access.last_run": "Last checked: {when}",
  "access.limit_broker": "The broker keeps the values. Agents can use them but not read them.",
  "access.limit_broker_open":
    "The broker is running, but agents can still read values. The reason is shown here.",
  "access.limit_stage1":
    "Stage 1: agents run under the same account and can read the file. This only prevents showing values by accident.",
  "access.more": "Show {n} more",
  "access.names": "Stored names",
  "access.names_none": "No entries yet.",
  "access.never_run": "Not checked yet.",
  "access.off": "Not switched on for this hub.",
  "access.open_notices": "Open notices",
  "access.problem_bad_line": "Line {line} is not NAME=value.",
  "access.problem_not_a_file": "The path is not a file.",
  "access.problem_open_mode": "Mode {mode}: other accounts can read it. Set 600.",
  "access.problem_too_large": "The file is too large and is not read.",
  "access.problem_too_short": "{name} is too short to be redacted reliably.",
  "access.problem_unreadable": "The file cannot be read.",
  "access.scan_now": "Check now",
  "access.title": "Accesses",
  "access.warn_no_passphrase": "no passphrase",
  "access.warn_open_mode": "Mode {mode}: readable by others",
};

const catalogs = { de, en };

export type AccessI18nKey = keyof typeof de;
export type AccessI18nPattern = `access.${string}`;

export function tAccess(key: AccessI18nKey, params?: I18nParams): string {
  return translate(catalogs, key, params);
}

export function tAccessDynamic(key: AccessI18nPattern, params?: I18nParams): string {
  return translate(catalogs, key, params);
}
