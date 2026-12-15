/**
 * Feature-Texte GitGraph — generiert (EPIC-P112 T112.60 / R6, T112.104).
 * Quelle: scripts/i18n-catalog/features.json — nicht von Hand pflegen.
 * tGitGraph(key): Schlüssel geprüft vom Compiler. tGitGraphDynamic(key): zur Laufzeit gebildete
 * Schlüssel, nur im Namensraum des Eigentümers. Gemeinsame Texte (common) bleiben bei shared `t`.
 */
// shared `t` gereicht: eine Importzeile für eigene und gemeinsame Texte.
import { translate, t, type I18nParams } from "../../shared/i18n/index.ts";
export { t };

const de = {
  "git-graph.checkpoint": "Checkpoint",
  "git-graph.checkpoint_branch": "Branch laut Entire:",
  "git-graph.checkpoint_files": "Geänderte Dateien (aus Git)",
  "git-graph.checkpoint_loading": "Lade Checkpoint von Entire …",
  "git-graph.checkpoint_no_sessions": "Entire nennt zu diesem Checkpoint keine Session.",
  "git-graph.checkpoint_open": "Entire-Checkpoint öffnen:",
  "git-graph.checkpoint_unqueryable":
    "Diese Angabe hat nicht die Form einer Checkpoint-ID — bei Entire wird nicht nachgefragt.",
  "git-graph.commits_missing": "Commits — ältere fehlen sichtbar.",
  "git-graph.entire_as_of": "Stand",
  "git-graph.entire_loading": "Frage Entire …",
  "git-graph.entire_no_trails": "Entire verbunden, keine Trails",
  "git-graph.entire_not_connected": "Entire nicht verbunden",
  "git-graph.entire_remote":
    "Entire nicht verbunden: Trails gibt es nur auf dem Hub, auf dem die Session läuft (nicht über die Flotte).",
  "git-graph.entire_trails": "Entire verbunden, Trails:",
  "git-graph.entire_truncated": "weitere Trails bei Entire — Liste gekappt",
  "git-graph.gitgraph_loading": "Lade Git-Graph …",
  "git-graph.gitgraph_not_loadable": "Git-Graph nicht ladbar:",
  "git-graph.head_title": "Hier steht der Arbeitsstand (HEAD)",
  "git-graph.history_capped": "Verlauf gekappt: neueste",
  "git-graph.lanes_note":
    "Jede Farbe ist eine Spur (Lane): Eine Linie, die sich in eine andere Spur einfädelt, ist ein Merge. Namen am Commit sind Branches/Tags, ⇄ = lokal und Remote stehen gleich. Worktree-Sessions heißen „Session …“ (Hover = voller Ref).",
  "git-graph.merge_from": "Führt",
  "git-graph.merge_into": "in diesen Zweig ein",
  "git-graph.merge_outside": "(älter als der geladene Verlauf)",
  "git-graph.more_files_capped": "… weitere Dateien gekappt",
  "git-graph.no_file_changes": "keine Dateiänderungen",
  "git-graph.no_repo_hint":
    "Dieses Projekt ist kein Git-Repository (kein .git im Ordner). Mit „git init“ im Projektordner beginnt ein Verlauf; danach erscheint er hier.",
  "git-graph.remote_in_sync": "lokal und Remote zeigen auf denselben Commit",
  "git-graph.timeline_empty": "Keine Einträge in der Timeline.",
  "git-graph.timeline_incomplete": "Timeline unvollständig — Entire konnte nicht alles laden.",
  "git-graph.timeline_loading": "Timeline lädt …",
  "git-graph.timeline_truncated": "Timeline gekappt: nur die neuesten Einträge.",
  "git-graph.timeline_unplaced": "Ohne Commit-Zeile im Graphen",
  "git-graph.tokens_cache_read": "Cache gelesen",
  "git-graph.tokens_cache_write": "Cache geschrieben",
  "git-graph.tokens_calls": "API-Aufrufe",
  "git-graph.tokens_input": "Token Eingabe",
  "git-graph.tokens_none": "Keine Token-Angaben.",
  "git-graph.tokens_output": "Token Ausgabe",
  "git-graph.trail_approval": "Freigabe:",
  "git-graph.trail_approvals": "Approvals:",
  "git-graph.trail_blocking": "blockierend",
  "git-graph.trail_branch_missing": "Branch liegt nicht im geladenen Verlauf.",
  "git-graph.trail_branch_status": "Branch-Status:",
  "git-graph.trail_dark": "Dark-Lauf · Ralph",
  "git-graph.trail_findings": "Findings:",
  "git-graph.trail_gates": "Gates:",
  "git-graph.trail_gates_none": "Entire liefert keine Merge-Gates.",
  "git-graph.trail_incomplete": "Unvollständig:",
  "git-graph.trail_mergeable": "mergebar",
  "git-graph.trail_no_branch": "Kein Branch dieses Repos in diesem Trail.",
  "git-graph.trail_not_mergeable": "nicht mergebar",
  "git-graph.trail_ready": "bereit zum Review",
  "git-graph.trail_status": "Status:",
  "git-graph.trail_unreadable": "Unlesbarer Eintrag (unbekanntes Format).",
  "git-graph.trails": "Trails",
} as const;

const en: Record<keyof typeof de, string> = {
  "git-graph.checkpoint": "Checkpoint",
  "git-graph.checkpoint_branch": "Branch according to Entire:",
  "git-graph.checkpoint_files": "Changed files (from Git)",
  "git-graph.checkpoint_loading": "Loading checkpoint from Entire…",
  "git-graph.checkpoint_no_sessions": "Entire names no session for this checkpoint.",
  "git-graph.checkpoint_open": "Open Entire checkpoint:",
  "git-graph.checkpoint_unqueryable":
    "This value does not look like a checkpoint ID — Entire is not asked.",
  "git-graph.commits_missing": "Commits — older ones visibly missing.",
  "git-graph.entire_as_of": "As of",
  "git-graph.entire_loading": "Asking Entire…",
  "git-graph.entire_no_trails": "Entire connected, no trails",
  "git-graph.entire_not_connected": "Entire not connected",
  "git-graph.entire_remote":
    "Entire not connected: trails are only available on the hub that runs the session (not across the fleet).",
  "git-graph.entire_trails": "Entire connected, trails:",
  "git-graph.entire_truncated": "more trails at Entire — list capped",
  "git-graph.gitgraph_loading": "Loading git graph…",
  "git-graph.gitgraph_not_loadable": "Git graph not loadable: ",
  "git-graph.head_title": "Working state is here (HEAD)",
  "git-graph.history_capped": "History capped: newest ",
  "git-graph.lanes_note":
    "Each color is a lane: a line that joins another lane is a merge. Names on a commit are branches/tags, ⇄ = local and remote are equal. Worktree sessions appear as “Session …” (hover = full ref).",
  "git-graph.merge_from": "Brings",
  "git-graph.merge_into": "into this branch",
  "git-graph.merge_outside": "(older than the loaded history)",
  "git-graph.more_files_capped": "… more files capped",
  "git-graph.no_file_changes": "no file changes",
  "git-graph.no_repo_hint":
    "This project is not a Git repository (no .git in the folder). Run “git init” in the project folder to start a history; it will show up here.",
  "git-graph.remote_in_sync": "local and remote point at the same commit",
  "git-graph.timeline_empty": "No entries in the timeline.",
  "git-graph.timeline_incomplete": "Timeline incomplete — Entire could not load everything.",
  "git-graph.timeline_loading": "Loading timeline…",
  "git-graph.timeline_truncated": "Timeline capped: newest entries only.",
  "git-graph.timeline_unplaced": "Without a commit row in the graph",
  "git-graph.tokens_cache_read": "Cache read",
  "git-graph.tokens_cache_write": "Cache written",
  "git-graph.tokens_calls": "API calls",
  "git-graph.tokens_input": "Input tokens",
  "git-graph.tokens_none": "No token figures.",
  "git-graph.tokens_output": "Output tokens",
  "git-graph.trail_approval": "Approval:",
  "git-graph.trail_approvals": "Approvals:",
  "git-graph.trail_blocking": "blocking",
  "git-graph.trail_branch_missing": "Branch is not in the loaded history.",
  "git-graph.trail_branch_status": "Branch status:",
  "git-graph.trail_dark": "Dark run · Ralph",
  "git-graph.trail_findings": "Findings:",
  "git-graph.trail_gates": "Gates:",
  "git-graph.trail_gates_none": "Entire provides no merge gates.",
  "git-graph.trail_incomplete": "Incomplete:",
  "git-graph.trail_mergeable": "mergeable",
  "git-graph.trail_no_branch": "No branch of this repository in this trail.",
  "git-graph.trail_not_mergeable": "not mergeable",
  "git-graph.trail_ready": "ready for review",
  "git-graph.trail_status": "Status:",
  "git-graph.trail_unreadable": "Unreadable entry (unknown format).",
  "git-graph.trails": "Trails",
};

const catalogs = { de, en };

export type GitGraphI18nKey = keyof typeof de;
export type GitGraphI18nPattern = `git-graph.${string}`;

export function tGitGraph(key: GitGraphI18nKey, params?: I18nParams): string {
  return translate(catalogs, key, params);
}

export function tGitGraphDynamic(key: GitGraphI18nPattern, params?: I18nParams): string {
  return translate(catalogs, key, params);
}
