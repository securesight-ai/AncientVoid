/**
 * Feature-Texte Team — generiert (EPIC-P112 T112.60 / R6, T112.104).
 * Quelle: scripts/i18n-catalog/features.json — nicht von Hand pflegen.
 * tTeam(key): Schlüssel geprüft vom Compiler. tTeamDynamic(key): zur Laufzeit gebildete
 * Schlüssel, nur im Namensraum des Eigentümers. Gemeinsame Texte (common) bleiben bei shared `t`.
 */
// shared `t` gereicht: eine Importzeile für eigene und gemeinsame Texte.
import { translate, t, type I18nParams } from "../../shared/i18n/index.ts";
export { t };

const de = {
  "team.adapter_frag": "· Adapter:",
  "team.allowed_models": "Erlaubte Modelle",
  "team.as_of": "Stand:",
  "team.attempt_frag": "· Versuch",
  "team.changes_locked": ", Änderungen gesperrt.",
  "team.code_failed": "Code abgelehnt",
  "team.code_ok": "Code akzeptiert",
  "team.code_placeholder": "12345678",
  "team.confirm": "Bestätigen",
  "team.coordinator": "Koordinator",
  "team.coordinator_session": "Koordinator-Session",
  "team.create_invite": "Einladung erzeugen",
  "team.create_team": "Neues Team anlegen",
  "team.deliveries": "Lieferungen",
  "team.depends_on": "hängt ab von",
  "team.done_frag": "erledigt ·",
  "team.empty_default": "leer = Standardmodell je Adapter; mehrere per Komma",
  "team.from_the": "vom",
  "team.invite_created": "Einladung bereit — Text an den Partner geben (nie als URL).",
  "team.invite_failed": "Einladung fehlgeschlagen",
  "team.invite_hint": "Text, Präfix avteam1., 10 Minuten, einmalig",
  "team.invite_text": "Einladungstext",
  "team.join": "Beitreten",
  "team.join_failed": "Beitritt abgelehnt",
  "team.join_invite": "Einladung einfügen",
  "team.join_placeholder": "avteam1.…",
  "team.joined": "Beigetreten — Code vorlesen, Partner tippt",
  "team.listen_off": "Team-Kopplung aus (team.listen fehlt in der Hub-Config).",
  "team.models_frag": "· Modelle:",
  "team.new_team": "Neues Team",
  "team.no_teams": "Noch keine Teams",
  "team.offline_last": "Offline / Host nicht erreichbar — letzter Stand",
  "team.pairing_title": "Team-Kopplung",
  "team.parallelism": "Parallelität",
  "team.parallelism_frag": "· Parallelität:",
  "team.plan_frag": "· Plan:",
  "team.project_colon": "Projekt:",
  "team.read_aloud": "Vorlesen",
  "team.read_aloud_hint": "Anderen Kanal nutzen (Anruf); nie denselben Chat",
  "team.result_blob": "Ergebnis als Blob abgelegt:",
  "team.session_arrow": "Session ↗",
  "team.start_team": "Team starten",
  "team.state": "Zustand",
  "team.stop_team": "Team stoppen",
  "team.stop_team_q": "Dieses Team wirklich stoppen?",
  "team.tasks_done": "Tasks erledigt ·",
  "team.team_explain":
    "Ein Team ist ein großer Auftrag, den der Hub auf mehrere Agenten-Sessions verteilt.",
  "team.teams": "Teams",
  "team.title": "Titel",
  "team.type_code": "Code tippen",
  "team.type_code_hint": "Acht Stellen, die der Partner vorliest",
  "team.worker_adapter": "Worker-Adapter",
} as const;

const en: Record<keyof typeof de, string> = {
  "team.adapter_frag": "· Adapter: ",
  "team.allowed_models": "Allowed models ",
  "team.as_of": "As of: ",
  "team.attempt_frag": "· Attempt ",
  "team.changes_locked": ", changes locked.",
  "team.code_failed": "Code rejected",
  "team.code_ok": "Code accepted",
  "team.code_placeholder": "12345678",
  "team.confirm": "Confirm",
  "team.coordinator": "Coordinator ",
  "team.coordinator_session": "Coordinator session",
  "team.create_invite": "Create invite",
  "team.create_team": "Create new team",
  "team.deliveries": "Deliveries",
  "team.depends_on": "depends on ",
  "team.done_frag": "done · ",
  "team.empty_default": "empty = default model per adapter; several comma-separated",
  "team.from_the": "from the ",
  "team.invite_created": "Invite ready — share the text with your partner (never as a URL).",
  "team.invite_failed": "Invite failed",
  "team.invite_hint": "Text, prefix avteam1., 10 minutes, one use",
  "team.invite_text": "Invite text",
  "team.join": "Join",
  "team.join_failed": "Join rejected",
  "team.join_invite": "Paste invite",
  "team.join_placeholder": "avteam1.…",
  "team.joined": "Joined — read your code aloud; partner types it",
  "team.listen_off": "Team pairing off (team.listen missing from hub config).",
  "team.models_frag": "· Models: ",
  "team.new_team": "New team",
  "team.no_teams": "No teams yet",
  "team.offline_last": "Offline / host unreachable — last state",
  "team.pairing_title": "Team pairing",
  "team.parallelism": "Parallelism ",
  "team.parallelism_frag": "· Parallelism: ",
  "team.plan_frag": "· Plan: ",
  "team.project_colon": "Project: ",
  "team.read_aloud": "Read aloud",
  "team.read_aloud_hint": "Use another channel (call); never the same chat",
  "team.result_blob": "Result stored as blob: ",
  "team.session_arrow": "Session ↗",
  "team.start_team": "Start team",
  "team.state": "State",
  "team.stop_team": "Stop team",
  "team.stop_team_q": "Really stop this team?",
  "team.tasks_done": "Tasks done · ",
  "team.team_explain":
    "A team is a large assignment that the hub spreads across several agent sessions.",
  "team.teams": "Teams",
  "team.title": "Title ",
  "team.type_code": "Type code",
  "team.type_code_hint": "Eight digits your partner reads aloud",
  "team.worker_adapter": "Worker adapter",
};

const catalogs = { de, en };

export type TeamI18nKey = keyof typeof de;
export type TeamI18nPattern = `team.${string}`;

export function tTeam(key: TeamI18nKey, params?: I18nParams): string {
  return translate(catalogs, key, params);
}

export function tTeamDynamic(key: TeamI18nPattern, params?: I18nParams): string {
  return translate(catalogs, key, params);
}
