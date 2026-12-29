/**
 * Feature-Texte Swarm — generiert (EPIC-P112 T112.60 / R6, T112.104).
 * Quelle: scripts/i18n-catalog/features.json — nicht von Hand pflegen.
 * tSwarm(key): Schlüssel geprüft vom Compiler. tSwarmDynamic(key): zur Laufzeit gebildete
 * Schlüssel, nur im Namensraum des Eigentümers. Gemeinsame Texte (common) bleiben bei shared `t`.
 */
// shared `t` gereicht: eine Importzeile für eigene und gemeinsame Texte.
import { translate, t, type I18nParams } from "../../shared/i18n/index.ts";
export { t };

const de = {
  "swarm.active": "aktiv",
  "swarm.adapter_frag": "· Adapter:",
  "swarm.allowed_models": "Erlaubte Modelle",
  "swarm.archive": "Archivieren",
  "swarm.archive_empty": "Keine archivierten Swarms.",
  "swarm.archive_list": "Archiv",
  "swarm.as_of": "Stand:",
  "swarm.attempt_frag": "· Versuch",
  "swarm.back": "Zurück",
  "swarm.back_to_active": "← Aktive Swarms",
  "swarm.beta_hint":
    "Beta: Ein Swarm lohnt sich für kleine Aufgaben bisher nicht. In der Messreihe vom 23.12.2026 war dasselbe Modell allein zuverlässiger und sparsamer als im Swarm.",
  "swarm.changes_locked": ", Änderungen gesperrt.",
  "swarm.coordinator": "Koordinator",
  "swarm.coordinator_session": "Koordinator-Session",
  "swarm.delete": "Löschen",
  "swarm.delete_q":
    "Diesen Swarm endgültig löschen? Plan, Aufgaben und Ergebnisse gehen verloren; die Sessions der Agenten bleiben.",
  "swarm.deliveries": "Lieferungen",
  "swarm.delivery": "Lieferung",
  "swarm.depends_on": "hängt ab von",
  "swarm.done_frag": "erledigt ·",
  "swarm.empty_default": "leer = Standardmodell je Adapter; mehrere per Komma",
  "swarm.finished": "fertig",
  "swarm.frame": "Rahmen",
  "swarm.from_the": "vom",
  "swarm.given": "Vorgegebener Plan",
  "swarm.goal": "Ziel",
  "swarm.launch": "Los",
  "swarm.models_frag": "· Modelle:",
  "swarm.new_swarm": "Neuer Swarm",
  "swarm.next": "Weiter",
  "swarm.no_swarms": "Noch keine Swarms",
  "swarm.of": "von",
  "swarm.offline_last": "Offline / Host nicht erreichbar — letzter Stand",
  "swarm.parallel_limit": "parallel möglich",
  "swarm.parallelism": "Parallelität",
  "swarm.parallelism_frag": "· Parallelität:",
  "swarm.plan": "Plan",
  "swarm.plan_frag": "· Plan:",
  "swarm.previous": "Frühere Versuche",
  "swarm.project_colon": "Projekt:",
  "swarm.questions": "Rückfragen öffnen",
  "swarm.result_blob": "Ergebnis als Blob abgelegt:",
  "swarm.review": "Prüfung",
  "swarm.session_arrow": "Session ↗",
  "swarm.start_swarm": "Swarm starten",
  "swarm.stop_swarm": "Swarm stoppen",
  "swarm.stop_swarm_q": "Diesen Swarm wirklich stoppen?",
  "swarm.swarm_explain":
    "Ein Swarm ist ein großer Auftrag, den der Hub auf mehrere Agenten-Sessions verteilt.",
  "swarm.swarms": "Swarms",
  "swarm.tasks_done": "Tasks erledigt ·",
  "swarm.team": "Team",
  "swarm.title": "Titel",
  "swarm.turn": "Du bist dran",
  "swarm.unarchive": "Zurückholen",
  "swarm.work": "Arbeit",
  "swarm.worker_adapter": "Worker-Adapter",
} as const;

const en: Record<keyof typeof de, string> = {
  "swarm.active": "active",
  "swarm.adapter_frag": "· Adapter: ",
  "swarm.allowed_models": "Allowed models ",
  "swarm.archive": "Archive",
  "swarm.archive_empty": "No archived swarms.",
  "swarm.archive_list": "Archive",
  "swarm.as_of": "As of: ",
  "swarm.attempt_frag": "· Attempt ",
  "swarm.back": "Back",
  "swarm.back_to_active": "← Active swarms",
  "swarm.beta_hint":
    "Beta: so far a swarm does not pay off for small tasks. In the series of 2026-12-23 the same model alone was more reliable and more frugal than as a swarm.",
  "swarm.changes_locked": ", changes locked.",
  "swarm.coordinator": "Coordinator ",
  "swarm.coordinator_session": "Coordinator session",
  "swarm.delete": "Delete",
  "swarm.delete_q":
    "Delete this swarm for good? Plan, tasks and results are lost; the agents' sessions stay.",
  "swarm.deliveries": "Deliveries",
  "swarm.delivery": "Delivery",
  "swarm.depends_on": "depends on ",
  "swarm.done_frag": "done · ",
  "swarm.empty_default": "empty = default model per adapter; several comma-separated",
  "swarm.finished": "done",
  "swarm.frame": "Configuration",
  "swarm.from_the": "from the ",
  "swarm.given": "Supplied plan",
  "swarm.goal": "Goal",
  "swarm.launch": "Launch",
  "swarm.models_frag": "· Models: ",
  "swarm.new_swarm": "New swarm",
  "swarm.next": "Next",
  "swarm.no_swarms": "No swarms yet",
  "swarm.of": "of",
  "swarm.offline_last": "Offline / host unreachable — last state",
  "swarm.parallel_limit": "can run in parallel",
  "swarm.parallelism": "Parallelism ",
  "swarm.parallelism_frag": "· Parallelism: ",
  "swarm.plan": "Plan",
  "swarm.plan_frag": "· Plan: ",
  "swarm.previous": "Previous attempts",
  "swarm.project_colon": "Project: ",
  "swarm.questions": "Open questions",
  "swarm.result_blob": "Result stored as blob: ",
  "swarm.review": "Review",
  "swarm.session_arrow": "Session ↗",
  "swarm.start_swarm": "Start swarm",
  "swarm.stop_swarm": "Stop swarm",
  "swarm.stop_swarm_q": "Really stop this swarm?",
  "swarm.swarm_explain":
    "A swarm is a large assignment that the hub spreads across several agent sessions.",
  "swarm.swarms": "Swarms",
  "swarm.tasks_done": "Tasks done · ",
  "swarm.team": "Team",
  "swarm.title": "Title ",
  "swarm.turn": "Your turn",
  "swarm.unarchive": "Restore",
  "swarm.work": "Work",
  "swarm.worker_adapter": "Worker adapter",
};

const catalogs = { de, en };

export type SwarmI18nKey = keyof typeof de;
export type SwarmI18nPattern = `swarm.${string}`;

export function tSwarm(key: SwarmI18nKey, params?: I18nParams): string {
  return translate(catalogs, key, params);
}

export function tSwarmDynamic(key: SwarmI18nPattern, params?: I18nParams): string {
  return translate(catalogs, key, params);
}
