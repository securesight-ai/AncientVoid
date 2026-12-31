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
  "access.decided_proposals": "Kürzlich entschieden",
  "access.entry_cert_hint":
    "Du brauchst dein Gerätezertifikat. Bleibt das Formular leer, kannst du es im Browser öffnen und das Zertifikat dort auswählen.",
  "access.entry_editor_way":
    "Bis dahin: Wert mit sudo av-zugang-edit secrets, Verwendung mit sudo av-zugang-edit rules.",
  "access.entry_missing":
    "Die Eingabe-Origin ist nicht eingerichtet. Ohne sie bleibt das Eintragen am Rechner.",
  "access.entry_missing_command":
    "Ein Befehl richtet sie ein: sudo …/apps/broker/install/install.sh --user <Konto> --entry <host:port> --hub <Adresse der PWA>",
  "access.entry_silent": "Die Eingabe-Origin ist eingerichtet, antwortet aber nicht: {origin}",
  "access.entry_silent_command":
    "Prüfe am Rechner: systemctl status ancientvoid-enrollment.service",
  "access.entry_unknown": "Der Hub hat noch nicht geantwortet.",
  "access.entry_unmatched":
    "Für diese App-Adresse ist kein Formular eingerichtet. Öffne AncientVoid über eine passende Adresse: {hubs}",
  "access.file": "Zugangsdatei",
  "access.file_hint":
    "Hier trägst du Passwörter und Schlüssel von Hand ein, je Zeile NAME=wert.",
  "access.found": "Gefunden auf diesem Rechner",
  "access.held_back": "Nicht senden",
  "access.held_body":
    "Deine Nachricht enthält ein Geheimnis. Nichts wurde gespeichert oder zugestellt. Trage den Wert unter {names} in diese Datei ein und schreib nur den Namen:",
  "access.held_key":
    "Angehalten ({names}). Lege den privaten Schlüssel in einer eigenen geschützten Datei ab. Entferne ihn vor dem Senden aus dem Entwurf.",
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
  "access.new_hint":
    "Einen neuen API-Zugang legst du im Chat an: Eine Session zeigt eine Karte, ein Tipp öffnet das Formular.",
  "access.off": "Auf diesem Hub nicht eingeschaltet.",
  "access.open_browser": "Im Browser öffnen",
  "access.open_notices": "Offene Hinweise",
  "access.open_proposal_line": "{repeats}-mal gemeldet",
  "access.open_proposals": "Offene Vorschläge",
  "access.problem_bad_line": "Zeile {line} ist kein NAME=wert.",
  "access.problem_not_a_file": "Der Pfad ist keine Datei.",
  "access.problem_open_mode": "Rechte {mode}: andere Konten können mitlesen. Setze 600.",
  "access.problem_too_large": "Die Datei ist zu groß und wird nicht gelesen.",
  "access.problem_too_short": "{name} ist zu kurz, um zuverlässig geschwärzt zu werden.",
  "access.problem_unreadable": "Die Datei ist nicht lesbar.",
  "access.proposal_blank_hint":
    "Ohne Vorschlag: Das Formular öffnet leer. Ziel und Pfade trägst du dort ein.",
  "access.proposal_blocked":
    "Der Browser hat das Fenster blockiert. Erlaube dieser App Popups und öffne es erneut.",
  "access.proposal_check_hint": "Prüfe Ziel und Pfade, bevor du den Schlüssel eingibst.",
  "access.proposal_closed": "Das Fenster wurde geschlossen, ohne dass etwas angelegt wurde.",
  "access.proposal_header": "Kopfzeile",
  "access.proposal_name": "Name",
  "access.proposal_not_found": "Der Hub kennt diesen Vorschlag nicht mehr.",
  "access.proposal_open_again": "Formular erneut öffnen",
  "access.proposal_open_form": "Formular öffnen",
  "access.proposal_paths": "Pfade",
  "access.proposal_reason": "Grund",
  "access.proposal_reject": "Ablehnen",
  "access.proposal_rejected": "Abgelehnt: {name} → {target}",
  "access.proposal_stored": "Zugang {name} ist angelegt. Die Probe bestand ({detail}).",
  "access.proposal_stored_failed":
    "Zugang {name} ist angelegt, aber die Probe scheiterte: {detail}",
  "access.proposal_stored_probing": "Gespeichert. Die Probe läuft.",
  "access.proposal_target": "Ziel",
  "access.proposal_title": "Zugang anlegen",
  "access.proposal_unseen":
    "Gespeichert, aber der Hub hat es noch nicht gesehen. Prüfe später unter Zugänge.",
  "access.proposal_waiting":
    "Das Formular ist im eigenen Fenster geöffnet. Prüfe dort Ziel und Pfade und füge den Schlüssel ein. Das Ergebnis der Probe erscheint hier.",
  "access.scan_now": "Jetzt prüfen",
  "access.setup_api":
    "Vorgeschlagener Name: {name}. Prüfe, ob der Dienst bereits einen offenen Eintrag hat. Neue API-Ziele und Pfade bestimmst du im sicheren Formular.",
  "access.setup_api_after":
    "Was passiert danach? Das Formular prüft Ziel und Pfade, dann speichert der Vermittler den Wert geschützt und meldet, ob die Probe am Ziel geklappt hat.",
  "access.setup_api_what":
    "Was ist das? Ein Agent hat den Namen {name} in einer Ausgabe gesehen — nur den Namen, nie den Wert. Hinterlegst du ihn, setzt der Vermittler den Wert bei Aufrufen an das Ziel ein, statt ihn im Chat zu zeigen.",
  "access.setup_api_where":
    "Woher bekomme ich den Wert? Nur vom Dienst, der ihn ausgestellt hat — in dessen Einstellungen oder im Dashboard. AncientVoid kann ihn nicht abrufen; schicke ihn nie in den Chat.",
  "access.setup_copied": "Kopiert",
  "access.setup_copy": "Beispiel kopieren",
  "access.setup_db":
    "Für PostgreSQL wählst du einen freien lokalen Port und einen Benutzer mit minimalen Rechten. Hinterlege das Passwort separat.",
  "access.setup_example": "Beispiel anpassen und im lokalen Regel-Editor ergänzen",
  "access.setup_existing":
    "Der Eintrag existiert bereits. Prüfe den Wert lokal. Das Geräteformular überschreibt keine Werte.",
  "access.setup_failed": "Kopieren fehlgeschlagen",
  "access.setup_key":
    "Private Schlüssel bleiben in einer eigenen geschützten Datei. Für SSH legst du sie unter /etc/ancientvoid-broker/keys/ ab. Prüfe den Hostschlüssel in known_hosts.",
  "access.setup_saved": "Gespeichert. Für diesen Eintrag liegt keine automatische Probe vor.",
  "access.setup_ssh":
    "Prüfe Host, Benutzer und den Hostschlüssel in known_hosts. Verweise auf die Schlüsseldatei oder einen hinterlegten Passwortnamen.",
  "access.setup_sudo":
    "Gib nur den genauen Befehl mit festen Argumenten frei. Ein sudo-Passwort wird nicht benötigt.",
  "access.setup_title": "Zugang einrichten",
  "access.setup_waiting":
    "Das sichere Formular ist geöffnet. Prüfe den Eintrag dort vor dem Speichern.",
  "access.show": "Anzeigen",
  "access.state_rejected": "abgelehnt",
  "access.state_stored_failed": "angelegt, Probe scheiterte",
  "access.state_stored_ok": "angelegt, Probe bestanden",
  "access.state_stored_probing": "angelegt, Probe läuft",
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
  "access.decided_proposals": "Decided recently",
  "access.entry_cert_hint":
    "You need your device certificate. If the form stays blank, open it in your browser and select the certificate there.",
  "access.entry_editor_way":
    "Until then: value with sudo av-zugang-edit secrets, use with sudo av-zugang-edit rules.",
  "access.entry_missing":
    "The entry origin is not set up. Without it, entering stays on the machine.",
  "access.entry_missing_command":
    "One command sets it up: sudo …/apps/broker/install/install.sh --user <account> --entry <host:port> --hub <address of the PWA>",
  "access.entry_silent": "The entry origin is set up but does not answer: {origin}",
  "access.entry_silent_command":
    "Check on the machine: systemctl status ancientvoid-enrollment.service",
  "access.entry_unknown": "The hub has not answered yet.",
  "access.entry_unmatched":
    "No form is configured for this app address. Open AncientVoid at a matching address: {hubs}",
  "access.file": "Secrets file",
  "access.file_hint": "Enter passwords and keys here by hand, one NAME=value per line.",
  "access.found": "Found on this machine",
  "access.held_back": "Do not send",
  "access.held_body":
    "Your message contains a secret. Nothing was stored or delivered. Enter the value into this file as {names} and write only the name:",
  "access.held_key":
    "Held back ({names}). Keep the private key in its own protected file. Remove it from the draft before sending.",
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
  "access.new_hint":
    "You add a new API access in the chat: a session shows a card, one tap opens the form.",
  "access.off": "Not switched on for this hub.",
  "access.open_browser": "Open in browser",
  "access.open_notices": "Open notices",
  "access.open_proposal_line": "reported {repeats} times",
  "access.open_proposals": "Open proposals",
  "access.problem_bad_line": "Line {line} is not NAME=value.",
  "access.problem_not_a_file": "The path is not a file.",
  "access.problem_open_mode": "Mode {mode}: other accounts can read it. Set 600.",
  "access.problem_too_large": "The file is too large and is not read.",
  "access.problem_too_short": "{name} is too short to be redacted reliably.",
  "access.problem_unreadable": "The file cannot be read.",
  "access.proposal_blank_hint":
    "Without a proposal: the form opens empty. You enter target and paths there.",
  "access.proposal_blocked":
    "The browser blocked the window. Allow popups for this app and open it again.",
  "access.proposal_check_hint": "Check the target and paths before entering your key.",
  "access.proposal_closed": "The window was closed without anything being added.",
  "access.proposal_header": "Header",
  "access.proposal_name": "Name",
  "access.proposal_not_found": "The hub no longer knows this proposal.",
  "access.proposal_open_again": "Open the form again",
  "access.proposal_open_form": "Open the form",
  "access.proposal_paths": "Paths",
  "access.proposal_reason": "Reason",
  "access.proposal_reject": "Reject",
  "access.proposal_rejected": "Rejected: {name} → {target}",
  "access.proposal_stored": "Access {name} is added. The probe passed ({detail}).",
  "access.proposal_stored_failed": "Access {name} is added, but the probe failed: {detail}",
  "access.proposal_stored_probing": "Stored. The probe is running.",
  "access.proposal_target": "Target",
  "access.proposal_title": "Add access",
  "access.proposal_unseen":
    "Stored, but the hub has not seen it yet. Check under accesses later.",
  "access.proposal_waiting":
    "The form is open in its own window. Check target and paths there and paste the key. The result of the probe shows up here.",
  "access.scan_now": "Check now",
  "access.setup_api":
    "Suggested name: {name}. Check for an existing pending entry first. Choose new API targets and paths in the secure form.",
  "access.setup_api_after":
    "What happens next? The form checks target and paths, then the broker stores the value protected and reports whether the probe at the target worked.",
  "access.setup_api_what":
    "What is it? An agent saw the name {name} in some output — only the name, never the value. If you store it, the broker inserts the value on calls to the target instead of showing it in the chat.",
  "access.setup_api_where":
    "Where do I get the value? Only from the service that issued it — in its settings or dashboard. AncientVoid cannot fetch it; never send it into the chat.",
  "access.setup_copied": "Copied",
  "access.setup_copy": "Copy example",
  "access.setup_db":
    "For PostgreSQL choose a free local port and a least-privilege user. Store the password separately.",
  "access.setup_example": "Adapt this example in the local rule editor",
  "access.setup_existing":
    "This entry exists. Check the value locally. The device form cannot overwrite values.",
  "access.setup_failed": "Copy failed",
  "access.setup_key":
    "Keep private keys in a protected file. For SSH, store it under /etc/ancientvoid-broker/keys/ and verify the host key in known_hosts.",
  "access.setup_saved": "Saved. This entry has no automatic connection check.",
  "access.setup_ssh":
    "Verify the host, user and host key in known_hosts. Reference the key file or a stored password name.",
  "access.setup_sudo":
    "Allow only the exact command and fixed arguments. No sudo password is needed.",
  "access.setup_title": "Set up access",
  "access.setup_waiting": "The secure form is open. Check the entry there before saving.",
  "access.show": "Show",
  "access.state_rejected": "rejected",
  "access.state_stored_failed": "added, probe failed",
  "access.state_stored_ok": "added, probe passed",
  "access.state_stored_probing": "added, probe running",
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
