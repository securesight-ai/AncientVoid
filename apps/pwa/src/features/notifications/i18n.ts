/**
 * Feature-Texte Notifications — generiert (EPIC-P112 T112.60 / R6, T112.104).
 * Quelle: scripts/i18n-catalog/features.json — nicht von Hand pflegen.
 * tNotifications(key): Schlüssel geprüft vom Compiler. tNotificationsDynamic(key): zur Laufzeit gebildete
 * Schlüssel, nur im Namensraum des Eigentümers. Gemeinsame Texte (common) bleiben bei shared `t`.
 */
// shared `t` gereicht: eine Importzeile für eigene und gemeinsame Texte.
import { translate, t, type I18nParams } from "../../shared/i18n/index.ts";
export { t };

const de = {
  "notifications.all_groups": "Alle · {n}",
  "notifications.analyze": "Fehler analysieren",
  "notifications.approval":
    "Vergleiche die aktuellen Argumente mit der Freigabe. Prüfe jede Änderung vor einer neuen Freigabe.",
  "notifications.caught_up": "Keine neuen Meldungen",
  "notifications.diagnose":
    "Was wolltest du erreichen? Öffne die Meldung und prüfe, was zuletzt funktioniert hat. Wiederhole nur einen sicheren Schritt und vergleiche das Ergebnis.",
  "notifications.empty": "noch keine Meldungen",
  "notifications.for_chat": "Zum Kopieren in den betroffenen Chat",
  "notifications.fresh": "Neu",
  "notifications.help_prompt":
    "Hilf mir, die Fehlermeldung vom {time} einzuordnen. Frag mich nach meinem Ziel. Prüfe, ob das Problem noch besteht, und trenne Belege von Vermutungen. Schlag mir einen sicheren Schritt und eine Erfolgskontrolle vor. Warte vor Änderungen auf mein Okay.",
  "notifications.hours_ago": "vor {n} h",
  "notifications.hub_back": "Verbindung zum Hub wieder da",
  "notifications.minutes_ago": "vor {n} min",
  "notifications.more_suffix": "weitere Meldungen",
  "notifications.new_groups": "Neu · {n}",
  "notifications.now": "gerade eben",
  "notifications.p_error":
    "Befunde oder Entscheidung nicht verfügbar. Zugang github-issues prüfen.",
  "notifications.p_no": "Nein",
  "notifications.p_skip": "Abgelehnt",
  "notifications.p_unknown": "Versand unklar. Bitte auf GitHub prüfen.",
  "notifications.p_yes": "Ja",
  "notifications.provider":
    "Prüfe im Ereignisprotokoll den letzten erfolgreichen Schritt und die Provider-Meldung. Bei einem Limit die angegebene Wartezeit beachten.",
  "notifications.publish": "Öffentliches GitHub-Issue in {repo} anlegen?",
  "notifications.recovery":
    "Prüfe vor dem Neustart, ob der Prozess oder ein Hintergrundauftrag noch läuft.",
  "notifications.section_done": "Fertig",
  "notifications.sound_toggle": "Töne stumm oder laut schalten",
  "notifications.sound_toggle_hint": "Töne stumm/laut — mehr in den Tone-Einstellungen",
  "notifications.unread_count": "Benachrichtigungen ({n} neu)",
} as const;

const en: Record<keyof typeof de, string> = {
  "notifications.all_groups": "All · {n}",
  "notifications.analyze": "Investigate error",
  "notifications.approval":
    "Compare current arguments with the approval. Review changes before approving again.",
  "notifications.caught_up": "No new notifications",
  "notifications.diagnose":
    "What were you trying to do? Open the notification and check what last worked. Repeat only a safe step and compare results.",
  "notifications.empty": "no notifications yet",
  "notifications.for_chat": "Copy into the affected chat",
  "notifications.fresh": "New",
  "notifications.help_prompt":
    "Help me investigate the error at {time}. Ask about my goal. Check whether the problem persists and separate evidence from guesses. Suggest a safe step and a way to verify it. Wait for my approval before making changes.",
  "notifications.hours_ago": "{n} h ago",
  "notifications.hub_back": "Connection to the hub is back",
  "notifications.minutes_ago": "{n} min ago",
  "notifications.more_suffix": "more notifications",
  "notifications.new_groups": "New · {n}",
  "notifications.now": "just now",
  "notifications.p_error": "Findings or decision unavailable. Check github-issues access.",
  "notifications.p_no": "No",
  "notifications.p_skip": "Declined",
  "notifications.p_unknown": "Delivery uncertain. Check GitHub.",
  "notifications.p_yes": "Yes",
  "notifications.provider":
    "Check the last successful step and provider message in Events. For a rate limit, wait the indicated time.",
  "notifications.publish": "Create a public GitHub issue in {repo}?",
  "notifications.recovery":
    "Before restarting, check whether the process or a background job is still running.",
  "notifications.section_done": "Done",
  "notifications.sound_toggle": "Toggle sounds on or off",
  "notifications.sound_toggle_hint": "Sounds mute/loud — more in sound settings",
  "notifications.unread_count": "Notifications ({n} new)",
};

const catalogs = { de, en };

export type NotificationsI18nKey = keyof typeof de;
export type NotificationsI18nPattern = `notifications.${string}`;

export function tNotifications(key: NotificationsI18nKey, params?: I18nParams): string {
  return translate(catalogs, key, params);
}

export function tNotificationsDynamic(key: NotificationsI18nPattern, params?: I18nParams): string {
  return translate(catalogs, key, params);
}
