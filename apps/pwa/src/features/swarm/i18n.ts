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
  "swarm.add_task": "Aufgabe ergänzen",
  "swarm.allowed_models": "Erlaubte Modelle",
  "swarm.analyse":
    "Lies Stand und Problemindex. Prüfe frühere Versuche und formuliere eine überprüfbare Hypothese.",
  "swarm.archive": "Archivieren",
  "swarm.archive_empty": "Keine archivierten Swarms.",
  "swarm.archive_list": "Archiv",
  "swarm.as_of": "Stand:",
  "swarm.attempt_frag": "· Versuch",
  "swarm.back": "Zurück",
  "swarm.back_to_active": "← Aktive Swarms",
  "swarm.beta_hint":
    "Beta: Ein Swarm lohnt sich für kleine Aufgaben bisher nicht. In der Messreihe vom 23.12.2026 war dasselbe Modell allein zuverlässiger und sparsamer als im Swarm.",
  "swarm.catalog_failed":
    "Katalog nicht erreichbar. Modell-ID direkt eingeben oder Standard verwenden.",
  "swarm.changes_locked": ", Änderungen gesperrt.",
  "swarm.choose": "Planung",
  "swarm.coordinator": "Koordinator",
  "swarm.coordinator_session": "Koordinator-Session",
  "swarm.custom_plan": "Eigener Ablauf",
  "swarm.custom_target": "Eigene Besetzung",
  "swarm.default_model": "Harness-Standard",
  "swarm.delete": "Löschen",
  "swarm.delete_q":
    "Diesen Swarm endgültig löschen? Plan, Aufgaben und Ergebnisse gehen verloren; die Sessions der Agenten bleiben.",
  "swarm.deliveries": "Lieferungen",
  "swarm.delivery": "Lieferung",
  "swarm.depends_on": "hängt ab von",
  "swarm.done_frag": "erledigt ·",
  "swarm.empty_default": "leer = Standardmodell je Adapter; mehrere per Komma",
  "swarm.experiment":
    "Halte die Erwartung vor dem Versuch fest. Führe die Änderung und den gezielten Test durch. Dokumentiere auch Fehlschläge.",
  "swarm.finished": "fertig",
  "swarm.frame": "Rahmen",
  "swarm.from_the": "vom",
  "swarm.given": "Vorgegebener Plan",
  "swarm.goal": "Ziel",
  "swarm.harness": "Harness",
  "swarm.invalid_flow": "Prüfe Aufgaben, Skill-Namen und Harness-Auswahl.",
  "swarm.launch": "Los",
  "swarm.learning": "Learning-Loop",
  "swarm.missing_skill": "Skill fehlt im Projekt. Ersetzen oder Feld leeren.",
  "swarm.model": "Modell",
  "swarm.models_frag": "· Modelle:",
  "swarm.new_swarm": "Neuer Swarm",
  "swarm.next": "Weiter",
  "swarm.no_catalog": "Projektkatalog nicht erreichbar.",
  "swarm.no_swarms": "Noch keine Swarms",
  "swarm.of": "von",
  "swarm.offline_last": "Offline / Host nicht erreichbar — letzter Stand",
  "swarm.order":
    "Aufgabe vor Skill vor Phase vor Workflow. Aufgaben derselben Phase dürfen parallel laufen. Die nächste Phase wartet auf alle Ergebnisse.",
  "swarm.parallel_limit": "parallel möglich",
  "swarm.parallelism": "Parallelität",
  "swarm.parallelism_frag": "· Parallelität:",
  "swarm.phase": "Phase",
  "swarm.plan": "Plan",
  "swarm.plan_frag": "· Plan:",
  "swarm.previous": "Frühere Versuche",
  "swarm.project_colon": "Projekt:",
  "swarm.questions": "Rückfragen öffnen",
  "swarm.record":
    "Prüfe die Entscheidung, aktualisiere Akte, Index und Projektstand. Nenne noch offene Punkte.",
  "swarm.remove": "Entfernen",
  "swarm.result_blob": "Ergebnis als Blob abgelegt:",
  "swarm.review": "Prüfung",
  "swarm.session_arrow": "Session ↗",
  "swarm.skill": "Skill",
  "swarm.skill_note": "Der Hub lädt die Skill-Kette beim Start der Aufgabe.",
  "swarm.skill_roles": "Besetzung nach Skill",
  "swarm.start_swarm": "Swarm starten",
  "swarm.stop_swarm": "Swarm stoppen",
  "swarm.stop_swarm_q": "Diesen Swarm wirklich stoppen?",
  "swarm.swarm_explain":
    "Ein Swarm ist ein großer Auftrag, den der Hub auf mehrere Agenten-Sessions verteilt.",
  "swarm.swarms": "Swarms",
  "swarm.task": "Aufgabe",
  "swarm.tasks_done": "Tasks erledigt ·",
  "swarm.team": "Team",
  "swarm.title": "Titel",
  "swarm.turn": "Du bist dran",
  "swarm.unarchive": "Zurückholen",
  "swarm.verify":
    "Vergleiche Erwartung und Ergebnis anhand der Belege. Nenne Risiken und eine begründete Entscheidung.",
  "swarm.work": "Arbeit",
  "swarm.worker_adapter": "Worker-Adapter",
  "swarm.workflow": "Workflow",
} as const;

const en: Record<keyof typeof de, string> = {
  "swarm.active": "active",
  "swarm.adapter_frag": "· Adapter: ",
  "swarm.add_task": "Add task",
  "swarm.allowed_models": "Allowed models ",
  "swarm.analyse":
    "Read the status and problem index. Review prior attempts and formulate a testable hypothesis.",
  "swarm.archive": "Archive",
  "swarm.archive_empty": "No archived swarms.",
  "swarm.archive_list": "Archive",
  "swarm.as_of": "As of: ",
  "swarm.attempt_frag": "· Attempt ",
  "swarm.back": "Back",
  "swarm.back_to_active": "← Active swarms",
  "swarm.beta_hint":
    "Beta: so far a swarm does not pay off for small tasks. In the series of 2026-12-23 the same model alone was more reliable and more frugal than as a swarm.",
  "swarm.catalog_failed": "Catalog unavailable. Enter a model ID or use the default.",
  "swarm.changes_locked": ", changes locked.",
  "swarm.choose": "Planning",
  "swarm.coordinator": "Coordinator ",
  "swarm.coordinator_session": "Coordinator session",
  "swarm.custom_plan": "Custom workflow",
  "swarm.custom_target": "Override assignment",
  "swarm.default_model": "Harness default",
  "swarm.delete": "Delete",
  "swarm.delete_q":
    "Delete this swarm for good? Plan, tasks and results are lost; the agents' sessions stay.",
  "swarm.deliveries": "Deliveries",
  "swarm.delivery": "Delivery",
  "swarm.depends_on": "depends on ",
  "swarm.done_frag": "done · ",
  "swarm.empty_default": "empty = default model per adapter; several comma-separated",
  "swarm.experiment":
    "Record expectations before the experiment. Make the change and run a focused test. Record failures too.",
  "swarm.finished": "done",
  "swarm.frame": "Configuration",
  "swarm.from_the": "from the ",
  "swarm.given": "Supplied plan",
  "swarm.goal": "Goal",
  "swarm.harness": "Harness",
  "swarm.invalid_flow": "Check tasks, skill names and harness choices.",
  "swarm.launch": "Launch",
  "swarm.learning": "Learning loop",
  "swarm.missing_skill": "Skill missing from project. Replace it or clear this field.",
  "swarm.model": "Model",
  "swarm.models_frag": "· Models: ",
  "swarm.new_swarm": "New swarm",
  "swarm.next": "Next",
  "swarm.no_catalog": "Project catalog unavailable.",
  "swarm.no_swarms": "No swarms yet",
  "swarm.of": "of",
  "swarm.offline_last": "Offline / host unreachable — last state",
  "swarm.order":
    "Task overrides skill, then phase, then workflow. Tasks in the same phase can run together. The next phase waits for all results.",
  "swarm.parallel_limit": "can run in parallel",
  "swarm.parallelism": "Parallelism ",
  "swarm.parallelism_frag": "· Parallelism: ",
  "swarm.phase": "Phase",
  "swarm.plan": "Plan",
  "swarm.plan_frag": "· Plan: ",
  "swarm.previous": "Previous attempts",
  "swarm.project_colon": "Project: ",
  "swarm.questions": "Open questions",
  "swarm.record":
    "Check the decision and update the record, index and project status. List outstanding items.",
  "swarm.remove": "Remove",
  "swarm.result_blob": "Result stored as blob: ",
  "swarm.review": "Review",
  "swarm.session_arrow": "Session ↗",
  "swarm.skill": "Skill",
  "swarm.skill_note": "The hub loads the skill chain when the task starts.",
  "swarm.skill_roles": "Assignments by skill",
  "swarm.start_swarm": "Start swarm",
  "swarm.stop_swarm": "Stop swarm",
  "swarm.stop_swarm_q": "Really stop this swarm?",
  "swarm.swarm_explain":
    "A swarm is a large assignment that the hub spreads across several agent sessions.",
  "swarm.swarms": "Swarms",
  "swarm.task": "Task",
  "swarm.tasks_done": "Tasks done · ",
  "swarm.team": "Team",
  "swarm.title": "Title ",
  "swarm.turn": "Your turn",
  "swarm.unarchive": "Restore",
  "swarm.verify":
    "Compare the expected and actual results against the evidence. Report risks and a reasoned decision.",
  "swarm.work": "Work",
  "swarm.worker_adapter": "Worker adapter",
  "swarm.workflow": "Workflow",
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
