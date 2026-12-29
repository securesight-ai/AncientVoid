/**
 * Feature-Texte ProjectMemory — generiert (EPIC-P112 T112.60 / R6, T112.104).
 * Quelle: scripts/i18n-catalog/features.json — nicht von Hand pflegen.
 * tProjectMemory(key): Schlüssel geprüft vom Compiler. tProjectMemoryDynamic(key): zur Laufzeit gebildete
 * Schlüssel, nur im Namensraum des Eigentümers. Gemeinsame Texte (common) bleiben bei shared `t`.
 */
// shared `t` gereicht: eine Importzeile für eigene und gemeinsame Texte.
import { translate, t, type I18nParams } from "../../shared/i18n/index.ts";
export { t };

const de = {
  "project-memory.age_d": "vor {n} d",
  "project-memory.age_h": "vor {n} h",
  "project-memory.age_min": "vor {n} min",
  "project-memory.age_now": "gerade eben",
  "project-memory.attempts": "{checked} von {n} Versuchen geprüft",
  "project-memory.checked": "{n} geprüft",
  "project-memory.decided": "Was ist entschieden",
  "project-memory.decisions": "{n} Entscheidungen",
  "project-memory.decisions_one": "1 Entscheidung",
  "project-memory.empty": "Noch nichts festgehalten.",
  "project-memory.gap_attempt_without_result": "{ref}: Versuch ohne Ergebnis oder Beleg",
  "project-memory.gap_index_stale": "Der Index ist älter als die neueste Akte.",
  "project-memory.gap_no_status": "Es gibt noch keinen Stand.",
  "project-memory.gap_open_without_attempt": "{ref}: offen, noch kein Versuch",
  "project-memory.gap_status_stale":
    "Der Stand ist älter als die neueste Akte oder Entscheidung.",
  "project-memory.gaps": "Lücken",
  "project-memory.howto": "Wie machen wir es wieder",
  "project-memory.in_repo": "im Repo",
  "project-memory.managed": "auf diesem Rechner, außerhalb des Repos",
  "project-memory.open": "Projektgedächtnis öffnen",
  "project-memory.read_at": "gelesen {at}",
  "project-memory.show_line": "Zeile auf der Projektkarte zeigen",
  "project-memory.skills_none": "Keine Anleitungen im Projekt.",
  "project-memory.status_age": "Stand {age}",
  "project-memory.status_none": "kein Stand",
  "project-memory.tested": "Was wurde geprüft",
  "project-memory.title": "Projektgedächtnis",
  "project-memory.truncated": "Gekürzt: der Stand ist länger als eine Seite.",
  "project-memory.unreachable": "Projektgedächtnis nicht erreichbar.",
  "project-memory.where": "Wo stehen wir",
} as const;

const en: Record<keyof typeof de, string> = {
  "project-memory.age_d": "{n} d ago",
  "project-memory.age_h": "{n} h ago",
  "project-memory.age_min": "{n} min ago",
  "project-memory.age_now": "just now",
  "project-memory.attempts": "{checked} of {n} attempts checked",
  "project-memory.checked": "{n} checked",
  "project-memory.decided": "What is decided",
  "project-memory.decisions": "{n} decisions",
  "project-memory.decisions_one": "1 decision",
  "project-memory.empty": "Nothing recorded yet.",
  "project-memory.gap_attempt_without_result": "{ref}: attempt without result or evidence",
  "project-memory.gap_index_stale": "The index is older than the newest record.",
  "project-memory.gap_no_status": "There is no status yet.",
  "project-memory.gap_open_without_attempt": "{ref}: open, no attempt yet",
  "project-memory.gap_status_stale": "The status is older than the newest record or decision.",
  "project-memory.gaps": "Gaps",
  "project-memory.howto": "How we do it again",
  "project-memory.in_repo": "in the repo",
  "project-memory.managed": "on this machine, outside the repo",
  "project-memory.open": "Open project memory",
  "project-memory.read_at": "read {at}",
  "project-memory.show_line": "Show line on the project card",
  "project-memory.skills_none": "No skills in the project.",
  "project-memory.status_age": "Status {age}",
  "project-memory.status_none": "no status",
  "project-memory.tested": "What was tested",
  "project-memory.title": "Project memory",
  "project-memory.truncated": "Truncated: the status is longer than one page.",
  "project-memory.unreachable": "Project memory unreachable.",
  "project-memory.where": "Where we are",
};

const catalogs = { de, en };

export type ProjectMemoryI18nKey = keyof typeof de;
export type ProjectMemoryI18nPattern = `project-memory.${string}`;

export function tProjectMemory(key: ProjectMemoryI18nKey, params?: I18nParams): string {
  return translate(catalogs, key, params);
}

export function tProjectMemoryDynamic(key: ProjectMemoryI18nPattern, params?: I18nParams): string {
  return translate(catalogs, key, params);
}
