/**
 * Feature-Texte ReleaseNotes — generiert (EPIC-P112 T112.60 / R6, T112.104).
 * Quelle: scripts/i18n-catalog/features.json — nicht von Hand pflegen.
 * tReleaseNotes(key): Schlüssel geprüft vom Compiler. tReleaseNotesDynamic(key): zur Laufzeit gebildete
 * Schlüssel, nur im Namensraum des Eigentümers. Gemeinsame Texte (common) bleiben bei shared `t`.
 */
// shared `t` gereicht: eine Importzeile für eigene und gemeinsame Texte.
import { translate, t, type I18nParams } from "../../shared/i18n/index.ts";
export { t };

const de = {
  "release-notes.choose_project":
    "Wähle ein Projekt — seine gemergten PRs erscheinen hier chronologisch.",
  "release-notes.choose_project2": "Projekt wählen…",
  "release-notes.commit_desc_truncated": "Commit-Beschreibung gekürzt (Cap)",
  "release-notes.desc_truncated": "Beschreibung gekürzt (Cap)",
  "release-notes.filelist_truncated": "Dateiliste gekürzt (Cap)",
  "release-notes.files": "Dateien",
  "release-notes.listed": "gelistet",
  "release-notes.loading": "Release-Notes werden geladen…",
  "release-notes.no_merged": "Keine gemergten Pull-Requests im Verlauf.",
  "release-notes.no_notation": "ohne Notation",
  "release-notes.no_pr_desc": "keine PR-Beschreibung im Merge-Commit",
  "release-notes.older_not_loaded": "ältere PRs nicht geladen (Cap",
  "release-notes.what": "Was —",
  "release-notes.why": "Warum",
} as const;

const en: Record<keyof typeof de, string> = {
  "release-notes.choose_project":
    "Choose a project — its merged PRs appear here chronologically.",
  "release-notes.choose_project2": "Choose project…",
  "release-notes.commit_desc_truncated": "Commit description truncated (cap)",
  "release-notes.desc_truncated": "Description truncated (cap)",
  "release-notes.filelist_truncated": "File list truncated (cap)",
  "release-notes.files": "Files",
  "release-notes.listed": "listed",
  "release-notes.loading": "Loading release notes…",
  "release-notes.no_merged": "No merged pull requests in the history.",
  "release-notes.no_notation": "without notation",
  "release-notes.no_pr_desc": "no PR description in the merge commit",
  "release-notes.older_not_loaded": "older PRs not loaded (cap ",
  "release-notes.what": "What — ",
  "release-notes.why": "Why",
};

const catalogs = { de, en };

export type ReleaseNotesI18nKey = keyof typeof de;
export type ReleaseNotesI18nPattern = `release-notes.${string}`;

export function tReleaseNotes(key: ReleaseNotesI18nKey, params?: I18nParams): string {
  return translate(catalogs, key, params);
}

export function tReleaseNotesDynamic(key: ReleaseNotesI18nPattern, params?: I18nParams): string {
  return translate(catalogs, key, params);
}
