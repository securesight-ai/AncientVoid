/**
 * Feature-Texte Discovery — generiert (EPIC-P112 T112.60 / R6, T112.104).
 * Quelle: scripts/i18n-catalog/features.json — nicht von Hand pflegen.
 * tDiscovery(key): Schlüssel geprüft vom Compiler. tDiscoveryDynamic(key): zur Laufzeit gebildete
 * Schlüssel, nur im Namensraum des Eigentümers. Gemeinsame Texte (common) bleiben bei shared `t`.
 */
// shared `t` gereicht: eine Importzeile für eigene und gemeinsame Texte.
import { translate, t, type I18nParams } from "../../shared/i18n/index.ts";
export { t };

const de = {
  "discovery.as_copy": "Als Kopie",
  "discovery.filter_provider": "Nach Provider filtern",
  "discovery.filter_state": "Nach Zustand filtern",
  "discovery.fork": "Fork",
  "discovery.id": "ID",
  "discovery.last_frag": "· zuletzt",
  "discovery.mirror": "Spiegeln",
  "discovery.mirror_history": "Verlauf lesbar im Hub spiegeln — ohne Übernahme, nur lesen",
  "discovery.more_details": "Weitere Angaben und Aktionen",
  "discovery.no_match": "keine Session passt zum Filter",
  "discovery.own_copy": "Eigene Kopie fortsetzen — das Original bleibt unverändert",
  "discovery.ran_worktree": "Lief in einem Worktree des Projekts",
  "discovery.search_sessions": "Sessions durchsuchen",
  "discovery.search_sessions_hint": "Sessions durchsuchen: Titel, letzte Nachricht, Projekt …",
  "discovery.subagent": "Subagent",
  "discovery.subagent_of": "Subagent von",
  "discovery.type": "Art",
  "discovery.unknown_format": "unbekanntes Format",
} as const;

const en: Record<keyof typeof de, string> = {
  "discovery.as_copy": "As copy",
  "discovery.filter_provider": "Filter by provider",
  "discovery.filter_state": "Filter by state",
  "discovery.fork": "Fork",
  "discovery.id": "ID",
  "discovery.last_frag": "· last ",
  "discovery.mirror": "Mirror",
  "discovery.mirror_history":
    "Mirror readable history to the hub — without takeover, read only",
  "discovery.more_details": "More details and actions",
  "discovery.no_match": "no session matches the filter",
  "discovery.own_copy": "Continue with own copy — the original stays unchanged",
  "discovery.ran_worktree": "Ran in a worktree of the project",
  "discovery.search_sessions": "Search sessions",
  "discovery.search_sessions_hint": "Search sessions: title, last message, project …",
  "discovery.subagent": "Subagent",
  "discovery.subagent_of": "Subagent of ",
  "discovery.type": "Type",
  "discovery.unknown_format": "unknown format",
};

const catalogs = { de, en };

export type DiscoveryI18nKey = keyof typeof de;
export type DiscoveryI18nPattern = `discovery.${string}`;

export function tDiscovery(key: DiscoveryI18nKey, params?: I18nParams): string {
  return translate(catalogs, key, params);
}

export function tDiscoveryDynamic(key: DiscoveryI18nPattern, params?: I18nParams): string {
  return translate(catalogs, key, params);
}
