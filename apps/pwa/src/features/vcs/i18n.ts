/**
 * Feature-Texte Vcs — generiert (EPIC-P112 T112.60 / R6, T112.104).
 * Quelle: scripts/i18n-catalog/features.json — nicht von Hand pflegen.
 * tVcs(key): Schlüssel geprüft vom Compiler. tVcsDynamic(key): zur Laufzeit gebildete
 * Schlüssel, nur im Namensraum des Eigentümers. Gemeinsame Texte (common) bleiben bei shared `t`.
 */
// shared `t` gereicht: eine Importzeile für eigene und gemeinsame Texte.
import { translate, t, type I18nParams } from "../../shared/i18n/index.ts";
export { t };

const de = {
  "vcs.entire": "Entire",
  "vcs.git": "Git",
  "vcs.github": "GitHub",
  "vcs.gitlab": "GitLab",
  "vcs.open_for": "{provider} für {name} öffnen",
  "vcs.rail_label": "Versionskontrolle für {name}",
} as const;

const en: Record<keyof typeof de, string> = {
  "vcs.entire": "Entire",
  "vcs.git": "Git",
  "vcs.github": "GitHub",
  "vcs.gitlab": "GitLab",
  "vcs.open_for": "Open {provider} for {name}",
  "vcs.rail_label": "Version control for {name}",
};

const catalogs = { de, en };

export type VcsI18nKey = keyof typeof de;
export type VcsI18nPattern = `vcs.${string}`;

export function tVcs(key: VcsI18nKey, params?: I18nParams): string {
  return translate(catalogs, key, params);
}

export function tVcsDynamic(key: VcsI18nPattern, params?: I18nParams): string {
  return translate(catalogs, key, params);
}
