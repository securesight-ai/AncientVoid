import { resolveLanguage, type LanguageCode } from "../../../shared/i18n/index.ts";

const de = {
  filter: "Quellen filtern",
  placeholder: "Session, Worktree, Projekt …",
  other: "andere Maschine",
  project: "Projekt",
  session: "Session",
  all: "Alle",
  kinds: "Quellenart",
  projects: "Projekte",
  sessions: "Sessions",
} as const;

const en: Record<keyof typeof de, string> = {
  filter: "Filter sources",
  placeholder: "Session, worktree, project …",
  other: "other machine",
  project: "Project",
  session: "Session",
  all: "All",
  kinds: "Source kind",
  projects: "Projects",
  sessions: "Sessions",
};

const catalogs: Record<LanguageCode, Record<keyof typeof de, string>> = { de, en };

export function sourceLabel(key: keyof typeof de): string {
  const code = resolveLanguage();
  const chain: LanguageCode[] = code === "en" ? ["en", "de"] : [code, "en", "de"];
  for (const c of chain) {
    const v = catalogs[c][key];
    if (v !== undefined) return v;
  }
  return key;
}
