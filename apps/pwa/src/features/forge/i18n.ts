/**
 * Feature-Texte Forge — generiert (EPIC-P112 T112.60 / R6, T112.104).
 * Quelle: scripts/i18n-catalog/features.json — nicht von Hand pflegen.
 * tForge(key): Schlüssel geprüft vom Compiler. tForgeDynamic(key): zur Laufzeit gebildete
 * Schlüssel, nur im Namensraum des Eigentümers. Gemeinsame Texte (common) bleiben bei shared `t`.
 */
// shared `t` gereicht: eine Importzeile für eigene und gemeinsame Texte.
import { translate, t, type I18nParams } from "../../shared/i18n/index.ts";
export { t };

const de = {
  "forge.as_finding": "als Befund",
  "forge.child_pipeline": "→ Child-Pipeline #",
  "forge.close": "schließen",
  "forge.draft": "Draft",
  "forge.draft_mr": "Draft-MR",
  "forge.fetch": "Abruf",
  "forge.finding_data": "Befund (Daten — wird dem Agenten im Quellenrahmen zitiert) …",
  "forge.gitlab_placeholder": "https://gitlab.example/team/proj/-/merge_requests/7",
  "forge.into_composer": "In den Composer",
  "forge.issues_source": "Issues dieses Projekts als Session-Quelle",
  "forge.job_trace": "Job-Trace",
  "forge.kb_sha": "KB · SHA",
  "forge.link": "verknüpfen",
  "forge.link_mr": "MR verknüpfen",
  "forge.load": "laden",
  "forge.load_issues": "Issues laden",
  "forge.more_discussions": "Weitere Diskussionen als gezeigt — Liste gekappt.",
  "forge.mr_description": "MR-Beschreibung",
  "forge.mr_head": "· MR-Head",
  "forge.mr_new_commits": "MR hat neue Commits (veraltet — neu laden)",
  "forge.mr_title": "MR-Titel (Commit-Notation)",
  "forge.no_open_issues": "Keine offenen Issues.",
  "forge.no_pipelines": "Keine Pipelines für den Branch.",
  "forge.operations": "Operationen",
  "forge.pipelines": "Pipelines",
  "forge.pipelines_colon": "Pipelines:",
  "forge.prepare": "vorbereiten (read-only)",
  "forge.preview": "Vorschau",
  "forge.resolve": "lösen",
  "forge.send_finding": "Befund an Agenten senden",
  "forge.session_colon": "Session:",
  "forge.source": "Quelle:",
  "forge.start_session": "Session starten",
  "forge.threads": "Threads",
  "forge.trace": "Trace",
  "forge.trace_job": "Trace Job",
} as const;

const en: Record<keyof typeof de, string> = {
  "forge.as_finding": "as finding",
  "forge.child_pipeline": "→ Child pipeline #",
  "forge.close": "close",
  "forge.draft": "Draft",
  "forge.draft_mr": "Draft MR",
  "forge.fetch": "Fetch ",
  "forge.finding_data": "Finding (data — will be quoted to the agent in the source frame)…",
  "forge.gitlab_placeholder": "https://gitlab.example/team/proj/-/merge_requests/7",
  "forge.into_composer": "Into the composer",
  "forge.issues_source": "Issues of this project as session source",
  "forge.job_trace": "Job trace",
  "forge.kb_sha": "KB · SHA ",
  "forge.link": "link",
  "forge.link_mr": "Link MR",
  "forge.load": "load",
  "forge.load_issues": "Load issues",
  "forge.more_discussions": "More discussions than shown — list capped.",
  "forge.mr_description": "MR description",
  "forge.mr_head": "· MR head ",
  "forge.mr_new_commits": "MR has new commits (outdated — reload)",
  "forge.mr_title": "MR title (commit notation)",
  "forge.no_open_issues": "No open issues.",
  "forge.no_pipelines": "No pipelines for the branch.",
  "forge.operations": "Operations",
  "forge.pipelines": "Pipelines",
  "forge.pipelines_colon": "Pipelines: ",
  "forge.prepare": "prepare (read-only)",
  "forge.preview": "Preview",
  "forge.resolve": "resolve",
  "forge.send_finding": "Send finding to agent",
  "forge.session_colon": "Session: ",
  "forge.source": "Source: ",
  "forge.start_session": "Start session",
  "forge.threads": "Threads",
  "forge.trace": "Trace",
  "forge.trace_job": "Trace job ",
};

const catalogs = { de, en };

export type ForgeI18nKey = keyof typeof de;
export type ForgeI18nPattern = `forge.${string}`;

export function tForge(key: ForgeI18nKey, params?: I18nParams): string {
  return translate(catalogs, key, params);
}

export function tForgeDynamic(key: ForgeI18nPattern, params?: I18nParams): string {
  return translate(catalogs, key, params);
}
