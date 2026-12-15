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
  "notifications.empty": "noch keine Meldungen",
  "notifications.hours_ago": "vor {n} h",
  "notifications.hub_back": "Verbindung zum Hub wieder da",
  "notifications.hub_down": "Hub nicht erreichbar",
  "notifications.hub_down_detail": "Neue Meldungen kommen, sobald er wieder antwortet.",
  "notifications.minutes_ago": "vor {n} min",
  "notifications.more_suffix": "weitere Meldungen",
  "notifications.now": "gerade eben",
  "notifications.section_done": "Fertig",
  "notifications.sound_toggle": "Töne stumm oder laut schalten",
  "notifications.sound_toggle_hint": "Töne stumm/laut — mehr in den Tone-Einstellungen",
  "notifications.unread_count": "Benachrichtigungen ({n} neu)",
} as const;

const en: Record<keyof typeof de, string> = {
  "notifications.empty": "no notifications yet",
  "notifications.hours_ago": "{n} h ago",
  "notifications.hub_back": "Connection to the hub is back",
  "notifications.hub_down": "Hub unreachable",
  "notifications.hub_down_detail": "New messages will arrive as soon as it answers again.",
  "notifications.minutes_ago": "{n} min ago",
  "notifications.more_suffix": "more notifications",
  "notifications.now": "just now",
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
