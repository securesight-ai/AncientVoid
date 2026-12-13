/**
 * Filter-Texte Dateiquelle — lokal, bis files vollständig R6-katalogisiert ist.
 */
import { resolveLanguage, type LanguageCode } from "../../shared/i18n/index.ts";

const de = {
  "files.filter_sources": "Quellen filtern",
  "files.filter_sources_placeholder": "Session, Worktree, Projekt …",
  "files.other_machine": "andere Maschine",
  "files.project_prefix": "Projekt",
  "files.session_prefix": "Session",
  "files.source_all": "Alle",
  "files.source_kinds": "Quellenart",
  "files.source_projects": "Projekte",
  "files.source_sessions": "Sessions",
} as const;

const en: Record<keyof typeof de, string> = {
  "files.filter_sources": "Filter sources",
  "files.filter_sources_placeholder": "Session, worktree, project …",
  "files.other_machine": "other machine",
  "files.project_prefix": "Project",
  "files.session_prefix": "Session",
  "files.source_all": "All",
  "files.source_kinds": "Source kind",
  "files.source_projects": "Projects",
  "files.source_sessions": "Sessions",
};

const catalogs: Record<LanguageCode, Record<keyof typeof de, string>> = { de, en };

export type FilesI18nKey = keyof typeof de;

export function tFiles(key: FilesI18nKey): string {
  const code = resolveLanguage();
  const chain: LanguageCode[] = code === "en" ? ["en", "de"] : [code, "en", "de"];
  for (const c of chain) {
    const v = catalogs[c][key];
    if (v !== undefined) return v;
  }
  return key;
}
