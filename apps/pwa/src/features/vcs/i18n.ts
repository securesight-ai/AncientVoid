/**
 * Feature-Texte Vcs — generiert (EPIC-P112 T112.60 / R6).
 * Quelle: scripts/i18n-catalog/features.json — nicht von Hand pflegen.
 */
import { resolveLanguage, type LanguageCode } from "../../shared/i18n/index.ts";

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

const catalogs: Record<LanguageCode, Record<keyof typeof de, string>> = { de, en };

export type VcsI18nKey = keyof typeof de;

export function tVcs(key: VcsI18nKey): string {
  const code = resolveLanguage();
  const chain: LanguageCode[] = code === "en" ? ["en", "de"] : [code, "en", "de"];
  for (const c of chain) {
    const v = catalogs[c][key];
    if (v !== undefined) return v;
  }
  return key;
}
