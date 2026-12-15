/**
 * Feature-Texte Search — generiert (EPIC-P112 T112.60 / R6, T112.104).
 * Quelle: scripts/i18n-catalog/features.json — nicht von Hand pflegen.
 * tSearch(key): Schlüssel geprüft vom Compiler. tSearchDynamic(key): zur Laufzeit gebildete
 * Schlüssel, nur im Namensraum des Eigentümers. Gemeinsame Texte (common) bleiben bei shared `t`.
 */
// shared `t` gereicht: eine Importzeile für eigene und gemeinsame Texte.
import { translate, t, type I18nParams } from "../../shared/i18n/index.ts";
export { t };

const de = {
  "search.archived": "archiviert",
  "search.doc_error": "Dokuchecke fehlgeschlagen — der Hub meldet einen Fehler.",
  "search.doc_indexing":
    "Doku-Index wird aufgebaut (qmd) — die Sitzungstexte sind schon durchsucht.",
  "search.doc_no_project": "Für die Dokuchecke fehlt ein Projekt.",
  "search.docs_all_projects": "Doku in allen Projekten",
  "search.docs_more": "weitere Projekte nicht angefasst",
  "search.docs_projects": "Doku: {count} Projekte durchsucht",
  "search.engine_scan": "ohne Volltextindex — gefunden wird der Reihe nach, neueste zuerst",
  "search.fulltext_unavailable": "Volltextsuche nicht verfügbar —",
  "search.go": "Suchen",
  "search.head_docs": "Dokumente",
  "search.head_project_files": "Projektdateien",
  "search.head_sessions": "Sitzungen",
  "search.hidden_include": "auch diese durchsuchen",
  "search.hidden_roles":
    "{count} Fundstellen liegen in {roles} — diese Rollen sind abgeschaltet",
  "search.hit_on_hub": "auf {hub}",
  "search.hits_many": "{n} Fundstellen",
  "search.hits_one": "{n} Fundstelle",
  "search.hub_denied": "{label}: Zugang abgelehnt",
  "search.hub_error": "{label}: Fehler ({note})",
  "search.hub_offline": "{label}: nicht erreichbar",
  "search.hub_ok": "{label}: Fundstellen — Sitzungen {sessions}, Doku {docs}",
  "search.hub_skipped": "{label}: übersprungen — Projektauswahl gilt nur hier",
  "search.hub_unsupported": "{label}: dort keine Suchroute (anderer Hub zu alt)",
  "search.hubs_all": "andere Rechner einbeziehen",
  "search.hubs_none": "kein anderer Rechner gekoppelt",
  "search.index_empty": "noch keine Sitzungstexte indexiert",
  "search.index_line": "{lines} Texte aus {sessions} Sitzungen im Index",
  "search.jump_to_hit": "zur Fundstelle springen",
  "search.line": "Zeile",
  "search.load_more": "weitere Fundstellen laden",
  "search.mode_or": "kein Text enthielt alle Begriffe — gefunden nach einzelnen",
  "search.mode_part":
    "kein Text enthält die Begriffe als ganzes Wort — gefunden in Teilwörtern (z. B. „Angebot“ in „Sonderangebot“)",
  "search.mode_typo":
    "kein Text enthielt das gesuchte Wort — gefunden nach ähnlichem Wort: {terms}",
  "search.no_hits": "keine Treffer",
  "search.no_hits_any": "nichts gefunden — weder in Fragen und Antworten noch in der Doku",
  "search.no_md": "keine Markdown-Dokumente im Projekt",
  "search.not_installed":
    "ist auf diesem Hub nicht installiert. Die Dokumente unten lassen sich trotzdem öffnen.",
  "search.only_this_project": "nur dieses Projekt",
  "search.open_session": "Sitzung öffnen",
  "search.qmd": "qmd",
  "search.query_all": "alles durchsuchen: Fragen, Antworten, Doku…",
  "search.role_answer": "Antwort",
  "search.role_question": "Frage",
  "search.role_system": "System",
  "search.role_thinking": "Denken",
  "search.role_tool": "Werkzeug",
  "search.scope_all": "Alles",
  "search.scope_docs": "Doku",
  "search.scope_sessions": "Sitzungen",
  "search.sessions_unavailable": "Sitzungstexte sind auf diesem Hub nicht durchsuchbar.",
  "search.suggest": "meintest du {term}? {hits}",
  "search.where_docs": "Fundorte in der Doku",
} as const;

const en: Record<keyof typeof de, string> = {
  "search.archived": "archived",
  "search.doc_error": "Document search failed — the hub reports an error.",
  "search.doc_indexing":
    "Building the document index (qmd) — session texts are already searchable.",
  "search.doc_no_project": "No project selected for the document search.",
  "search.docs_all_projects": "docs in every project",
  "search.docs_more": "further projects not scanned",
  "search.docs_projects": "docs: {count} projects scanned",
  "search.engine_scan": "without a full-text index — matching runs in order, newest first",
  "search.fulltext_unavailable": "Full-text search unavailable — ",
  "search.go": "Search",
  "search.head_docs": "Documents",
  "search.head_project_files": "Project files",
  "search.head_sessions": "Sessions",
  "search.hidden_include": "search those too",
  "search.hidden_roles": "{count} matches sit in {roles} — those roles are switched off",
  "search.hit_on_hub": "on {hub}",
  "search.hits_many": "{n} matches",
  "search.hits_one": "{n} match",
  "search.hub_denied": "{label}: access refused",
  "search.hub_error": "{label}: error ({note})",
  "search.hub_offline": "{label}: not reachable",
  "search.hub_ok": "{label}: matches — sessions {sessions}, docs {docs}",
  "search.hub_skipped": "{label}: skipped — the project filter applies here only",
  "search.hub_unsupported": "{label}: no search route there (hub too old)",
  "search.hubs_all": "include the other hubs",
  "search.hubs_none": "no other hub is paired",
  "search.index_empty": "no session texts indexed yet",
  "search.index_line": "{lines} texts from {sessions} sessions in the index",
  "search.jump_to_hit": "jump to the match",
  "search.line": "Line",
  "search.load_more": "load more matches",
  "search.mode_or": "no single text held every term — matched on parts",
  "search.mode_part":
    "no text held the terms as whole words — matched inside longer words (e.g. “offer” inside “special offer”)",
  "search.mode_typo": "no text held the searched word — matched a similar word: {terms}",
  "search.no_hits": "no hits",
  "search.no_hits_any": "nothing found — not in questions and answers, not in the docs",
  "search.no_md": "no Markdown documents in the project",
  "search.not_installed":
    "is not installed on this hub. The documents below can still be opened.",
  "search.only_this_project": "this project only",
  "search.open_session": "open session",
  "search.qmd": "qmd",
  "search.query_all": "search everything: questions, answers, docs…",
  "search.role_answer": "Answer",
  "search.role_question": "Question",
  "search.role_system": "System",
  "search.role_thinking": "Thinking",
  "search.role_tool": "Tool",
  "search.scope_all": "All",
  "search.scope_docs": "Docs",
  "search.scope_sessions": "Sessions",
  "search.sessions_unavailable": "Session texts are not searchable on this hub.",
  "search.suggest": "did you mean {term}? {hits}",
  "search.where_docs": "found in docs",
};

const catalogs = { de, en };

export type SearchI18nKey = keyof typeof de;
export type SearchI18nPattern = `search.${string}`;

export function tSearch(key: SearchI18nKey, params?: I18nParams): string {
  return translate(catalogs, key, params);
}

export function tSearchDynamic(key: SearchI18nPattern, params?: I18nParams): string {
  return translate(catalogs, key, params);
}
