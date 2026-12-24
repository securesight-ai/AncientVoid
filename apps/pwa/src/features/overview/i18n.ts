/**
 * Feature-Texte Overview — generiert (EPIC-P112 T112.60 / R6, T112.104).
 * Quelle: scripts/i18n-catalog/features.json — nicht von Hand pflegen.
 * tOverview(key): Schlüssel geprüft vom Compiler. tOverviewDynamic(key): zur Laufzeit gebildete
 * Schlüssel, nur im Namensraum des Eigentümers. Gemeinsame Texte (common) bleiben bei shared `t`.
 */
// shared `t` gereicht: eine Importzeile für eigene und gemeinsame Texte.
import { translate, t, type I18nParams } from "../../shared/i18n/index.ts";
export { t };

const de = {
  "overview.content_chip": "{n} Fundstellen im Text",
  "overview.content_chip_one": "{n} Fundstelle im Text",
  "overview.content_hits": "{n} Fundstellen",
  "overview.content_hits_one": "{n} Fundstelle",
  "overview.content_in": "in {n} Sitzungen",
  "overview.content_in_one": "in {n} Sitzung",
  "overview.content_loading": "Inhalt der Sitzungen wird gesucht …",
  "overview.content_none": "kein Sitzungstext enthält den Begriff",
  "overview.content_tail": "— ein Tipp auf die Kachel springt hin",
  "overview.continue_here": "Hier weiterarbeiten…",
  "overview.guide_file": "docs/tutorial-erste-schritte.md",
  "overview.no_project":
    "Kein Projekt gefunden. Lege über „＋“ ein Projekt an oder trage projectRoots in hub.config.json ein.",
  "overview.probe_failed": "Probe-Session nicht gestartet.",
  "overview.probe_failed_detail": "Probe-Session nicht gestartet: {message}",
  "overview.side_background": "Background Task",
  "overview.side_cron": "Cron",
  "overview.side_ended_failed": "fehlgeschlagen",
  "overview.side_ended_ok": "erfolgreich beendet",
  "overview.side_for_days": "{n} d",
  "overview.side_for_hours": "{n} h",
  "overview.side_for_minutes": "{n} min",
  "overview.side_for_seconds": "{n} s",
  "overview.side_more": "+{n} weitere",
  "overview.side_next": "nächster Lauf {when}",
  "overview.side_origin_agent": "Herkunft: Agent (über hubctl activity gemeldet)",
  "overview.side_origin_agent_short": "A",
  "overview.side_origin_harness": "Herkunft: Harness",
  "overview.side_origin_harness_short": "H",
  "overview.side_origin_mixed": "Herkunft: Harness und Agent",
  "overview.side_origin_mixed_short": "H·A",
  "overview.side_running": "läuft",
  "overview.side_section": "Nebenläufe",
  "overview.side_since": "seit {when}",
  "overview.side_subagents": "Sub-Agents",
  "overview.side_unknown_kind": "unbekannte Art: {kind}",
  "overview.side_working": "arbeitet",
  "overview.step_create":
    "Lege über „＋“ deine erste Session an: Projekt und Provider wählen, Auftrag eingeben, starten.",
  "overview.step_probe":
    "Starte eine Probe-Session mit dem Testadapter (dummy) — dafür ist kein Provider nötig. Eine eigene Session legst du über „＋“ an.",
} as const;

const en: Record<keyof typeof de, string> = {
  "overview.content_chip": "{n} matches in the text",
  "overview.content_chip_one": "{n} match in the text",
  "overview.content_hits": "{n} matches",
  "overview.content_hits_one": "{n} match",
  "overview.content_in": "in {n} sessions",
  "overview.content_in_one": "in {n} session",
  "overview.content_loading": "searching session texts …",
  "overview.content_none": "no session text holds this term",
  "overview.content_tail": "— tapping a card jumps there",
  "overview.continue_here": "Continue working here…",
  "overview.guide_file": "docs/tutorial-erste-schritte.md",
  "overview.no_project":
    "No project found. Create one via “＋” or add projectRoots to hub.config.json.",
  "overview.probe_failed": "Probe session not started.",
  "overview.probe_failed_detail": "Probe session not started: {message}",
  "overview.side_background": "Background task",
  "overview.side_cron": "Cron",
  "overview.side_ended_failed": "failed",
  "overview.side_ended_ok": "finished successfully",
  "overview.side_for_days": "{n} d",
  "overview.side_for_hours": "{n} h",
  "overview.side_for_minutes": "{n} min",
  "overview.side_for_seconds": "{n} s",
  "overview.side_more": "+{n} more",
  "overview.side_next": "next run {when}",
  "overview.side_origin_agent": "Origin: agent (reported via hubctl activity)",
  "overview.side_origin_agent_short": "A",
  "overview.side_origin_harness": "Origin: harness",
  "overview.side_origin_harness_short": "H",
  "overview.side_origin_mixed": "Origin: harness and agent",
  "overview.side_origin_mixed_short": "H·A",
  "overview.side_running": "running",
  "overview.side_section": "Side runs",
  "overview.side_since": "since {when}",
  "overview.side_subagents": "Sub-agents",
  "overview.side_unknown_kind": "unknown kind: {kind}",
  "overview.side_working": "working",
  "overview.step_create":
    "Create your first session via “＋”: choose project and provider, enter the order, start.",
  "overview.step_probe":
    "Start a probe session with the test adapter (dummy) — no provider needed for that. Create your own session via “＋”.",
};

const catalogs = { de, en };

export type OverviewI18nKey = keyof typeof de;
export type OverviewI18nPattern = `overview.${string}`;

export function tOverview(key: OverviewI18nKey, params?: I18nParams): string {
  return translate(catalogs, key, params);
}

export function tOverviewDynamic(key: OverviewI18nPattern, params?: I18nParams): string {
  return translate(catalogs, key, params);
}
