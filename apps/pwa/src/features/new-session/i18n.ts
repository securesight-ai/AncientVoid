/**
 * Feature-Texte NewSession — generiert (EPIC-P112 T112.60 / R6, T112.104).
 * Quelle: scripts/i18n-catalog/features.json — nicht von Hand pflegen.
 * tNewSession(key): Schlüssel geprüft vom Compiler. tNewSessionDynamic(key): zur Laufzeit gebildete
 * Schlüssel, nur im Namensraum des Eigentümers. Gemeinsame Texte (common) bleiben bei shared `t`.
 */
// shared `t` gereicht: eine Importzeile für eigene und gemeinsame Texte.
import { translate, t, type I18nParams } from "../../shared/i18n/index.ts";
export { t };

const de = {
  "new-session.anthropic_model": "anthropic/claude-opus-5-5",
  "new-session.changes_in_git_copy":
    "Änderungen landen in einer eigenen Git-Kopie, dein Projekt bleibt unberührt. Standard.",
  "new-session.endpoint_url": "http://100.64.0.10:8100/v1",
  "new-session.gpubox": "gpubox",
  "new-session.gpubox_key": "$GPUBOX_KEY",
  "new-session.halogen_model": "halogen-qwen3.8-flash-next-uncensored-iq4xs",
  "new-session.opus": "Opus 5.5",
  "new-session.other_program_changes":
    "Änderungen anderer Programme (Editor, Terminal) kann AncientVoid nicht sperren, nur erkennen.",
  "new-session.setup_of": "Einrichtung: {detail}",
  "new-session.user_repo": "/home/user/repo",
  "new-session.writers_plural": "schreiben bereits {n} andere AncientVoid-Sessions ({list})",
  "new-session.writers_singular": "schreibt bereits eine andere AncientVoid-Session ({list})",
  "newsession.adapter": "Adapter",
  "newsession.add_create": "+ Anlegen",
  "newsession.add_entry": "Eintragen",
  "newsession.add_own_model_endpoint": "＋ Eigenes Modell / Endpunkt",
  "newsession.agent_works_in_project":
    "Der Agent arbeitet im Projektordner selbst. In Git-Projekten schreibt höchstens eine Session; Ordner ohne Git können mehrere Sessions teilen — nach ausdrücklicher Bestätigung.",
  "newsession.all_paren": "(alle)",
  "newsession.anthropic_compatible": "Anthropic-kompatibel",
  "newsession.api_key_env": "API-Schlüssel (optional, als $UMGEBUNGSVARIABLE)",
  "newsession.base_url": "Basis-URL",
  "newsession.catalog_failed": "Modellkatalog nicht verfügbar: {reason}",
  "newsession.check_factory_list": "Checkliste der Factory prüfen",
  "newsession.choose_task": "Nach Aufgabe wählen",
  "newsession.code_task": "Coding",
  "newsession.context_window_tokens": "Kontextfenster in Tokens (optional)",
  "newsession.control_task": "Steuerung",
  "newsession.display_name_optional": "Anzeigename (optional)",
  "newsession.driver_model": "Treiber-Modell",
  "newsession.endpoint_added": "Endpunkt in pi eingetragen — das Modell steht im Dropdown.",
  "newsession.endpoint_pi": "Endpunkt (pi)",
  "newsession.endpoint_replaced": "Endpunkt in pi ersetzt.",
  "newsession.example_prompt": "Refactore den Auth-Flow…",
  "newsession.factory_driver": "Factory-Treiber",
  "newsession.factory_driver_only": "Factory-Treiber läuft nur mit claude oder maki — „",
  "newsession.google_compatible": "Google-kompatibel",
  "newsession.hub_passes_id":
    "Der Hub reicht die Id unverändert weiter. Kennt der Harness sie nicht oder fehlt die Anmeldung beim Anbieter, scheitert der Zug sichtbar — es läuft nie ein anderes Modell.",
  "newsession.in_this_folder": "In diesem Ordner",
  "newsession.interface": "Schnittstelle",
  "newsession.line_creating": "Linie wird angelegt … das kann eine Minute dauern.",
  "newsession.model_id": "Modell-Id",
  "newsession.model_id_at_endpoint": "Modell-Id am Endpunkt",
  "newsession.model_saved": "Gespeichert — das Modell steht jetzt im Dropdown.",
  "newsession.model_thinks": "Modell denkt (Reasoning)",
  "newsession.multiple_sessions_accept":
    "Mehrere Sessions in diesem Ordner — ich nehme das Überschreibrisiko in Kauf.",
  "newsession.new_project_name": "neues Projekt (Name)",
  "newsession.no_git_no_separation":
    ". Ohne Git gibt es keine Trennung — beide können sich gegenseitig überschreiben.",
  "newsession.no_git_repo_in_roots": "kein Git-Repo in den Wurzeln (",
  "newsession.no_project_roots":
    "keine Projekt-Wurzeln konfiguriert — siehe docs/configuration.md, oder Pfad direkt eintippen",
  "newsession.not_possible_no_git": "Nicht möglich: kein Git-Projekt.",
  "newsession.observe_only_suffix": " (nur beobachten)",
  "newsession.offer_in_all_harnesses": "in allen Harnesses anbieten (sonst nur in",
  "newsession.openai_compatible": "OpenAI-kompatibel",
  "newsession.other_session_writes": "Hier schreibt bereits eine andere AncientVoid-Session (",
  "newsession.own_model_endpoint": "Eigenes Modell oder Endpunkt",
  "newsession.own_models": "Eigene Modelle",
  "newsession.own_path_below": "eigener Pfad (siehe unten)",
  "newsession.own_worktree": "Eigener Worktree",
  "newsession.path": "Pfad",
  "newsession.pick_missing": "Empfehlung nicht mehr verfügbar. Modell bitte prüfen.",
  "newsession.plan_task": "Planung",
  "newsession.preview_unavailable": "Vorschau nicht verfügbar",
  "newsession.prompt_optional": "Prompt (optional)",
  "newsession.provider_name": "Name des Providers",
  "newsession.remove_entry": "{id} entfernen",
  "newsession.replace_existing_provider": "den bestehenden Provider in pi ersetzen",
  "newsession.setup_incomplete":
    "Projekt eingerichtet, aber noch nicht bereit: {detail}. Es wurde kein Lauf gestartet — nach der Klärung erneut „Starten“.",
  "newsession.start": "Starten",
  "newsession.start_anyway_untouched":
    "Trotzdem starten — diese Änderungen bleiben unangetastet und gelten nicht als Leistung der Session.",
  "newsession.stop_or_choose": "). Erst beenden oder „Eigener Worktree“ wählen.",
  "newsession.this_suffix": " (dieser)",
  "newsession.tools_run_unasked": ": Tools laufen ungefragt, ohne Rückfrage an dich.",
  "newsession.type_path_note":
    ") — Pfad eintippen; ein noch fehlender Ordner wird beim Start angelegt",
  "newsession.unsaved_changes_in_project": "Ungesicherte Änderungen im Projekt (",
  "newsession.was_replaced": "“ wurde ersetzt.",
  "newsession.workplace_direct": "Arbeitsort direkt im Ordner",
  "newsession.workplace_worktree": "Arbeitsort Worktree",
  "newsession.worktree_base": "Startbasis des Worktrees",
  "newsession.worktree_base_local": "Aktueller Stand des Projektordners (lokaler HEAD)",
  "newsession.worktree_base_origin": "origin/{branch} — frisch geholt, sauberer Start",
  "newsession.worktree_separates_files_only":
    "Ein Worktree trennt nur Git-Dateien — keine Prozess- oder Netzwerkrechte. Was der Agent darf, regelt der Modus („Modus“ / Sandbox des Harness) unabhängig davon.",
  "newsession.worktree_suffix": " — Worktree",
  "newsession.writes_pi_models_json":
    "Schreibt in pi's models.json (mit Sicherung davor). Andere Provider dort bleiben unberührt; pi lädt die Datei beim Öffnen der Modellwahl neu.",
} as const;

const en: Record<keyof typeof de, string> = {
  "new-session.anthropic_model": "anthropic/claude-opus-5-5",
  "new-session.changes_in_git_copy":
    "Changes land in their own Git copy, your project stays untouched. Default.",
  "new-session.endpoint_url": "http://100.64.0.10:8100/v1",
  "new-session.gpubox": "gpubox",
  "new-session.gpubox_key": "$GPUBOX_KEY",
  "new-session.halogen_model": "halogen-qwen3.8-flash-next-uncensored-iq4xs",
  "new-session.opus": "Model 5.5",
  "new-session.other_program_changes":
    "AncientVoid cannot lock changes made by other programs (editor, terminal), only detect them.",
  "new-session.setup_of": "Setup: {detail}",
  "new-session.user_repo": "/home/user/repo",
  "new-session.writers_plural":
    "are already writing to {n} other AncientVoid sessions ({list})",
  "new-session.writers_singular": "is already writing to another AncientVoid session ({list})",
  "newsession.adapter": "Adapter",
  "newsession.add_create": "+ Create",
  "newsession.add_entry": "Add entry",
  "newsession.add_own_model_endpoint": "＋ Own model / endpoint",
  "newsession.agent_works_in_project":
    "The agent works in the project folder itself. In Git projects at most one session writes; folders without Git can be shared by several sessions — after explicit confirmation.",
  "newsession.all_paren": "(all)",
  "newsession.anthropic_compatible": "Anthropic-compatible",
  "newsession.api_key_env": "API key (optional, as $ENV_VAR)",
  "newsession.base_url": "Base URL",
  "newsession.catalog_failed": "Model catalog unavailable: {reason}",
  "newsession.check_factory_list": "Check the factory checklist",
  "newsession.choose_task": "Choose by task",
  "newsession.code_task": "Coding",
  "newsession.context_window_tokens": "Context window in tokens (optional)",
  "newsession.control_task": "Control",
  "newsession.display_name_optional": "Display name (optional)",
  "newsession.driver_model": "Driver model",
  "newsession.endpoint_added": "Endpoint added in pi — the model is in the dropdown.",
  "newsession.endpoint_pi": "Endpoint (pi)",
  "newsession.endpoint_replaced": "Endpoint replaced in pi.",
  "newsession.example_prompt": "Refactor the auth flow…",
  "newsession.factory_driver": "Factory driver",
  "newsession.factory_driver_only": "Factory driver only runs with claude or maki — “",
  "newsession.google_compatible": "Google-compatible",
  "newsession.hub_passes_id":
    "The hub passes the id through unchanged. If the harness does not know it or the provider sign-in is missing, the turn fails visibly — a different model never runs.",
  "newsession.in_this_folder": "In this folder",
  "newsession.interface": "Interface",
  "newsession.line_creating": "Line is being created … this may take a minute.",
  "newsession.model_id": "Model id",
  "newsession.model_id_at_endpoint": "Model id at the endpoint",
  "newsession.model_saved": "Saved — the model is now in the dropdown.",
  "newsession.model_thinks": "Model thinks (reasoning)",
  "newsession.multiple_sessions_accept":
    "Multiple sessions in this folder — I accept the overwrite risk.",
  "newsession.new_project_name": "new project (name)",
  "newsession.no_git_no_separation":
    ". Without Git there is no separation — both can overwrite each other.",
  "newsession.no_git_repo_in_roots": "no Git repo in the roots (",
  "newsession.no_project_roots":
    "no project roots configured — see docs/configuration.md, or type a path directly",
  "newsession.not_possible_no_git": "Not possible: no Git project.",
  "newsession.observe_only_suffix": " (observe only)",
  "newsession.offer_in_all_harnesses": "offer in all harnesses (otherwise only in",
  "newsession.openai_compatible": "OpenAI-compatible",
  "newsession.other_session_writes": "Another AncientVoid session is already writing here (",
  "newsession.own_model_endpoint": "Own model or endpoint",
  "newsession.own_models": "Own models",
  "newsession.own_path_below": "own path (see below)",
  "newsession.own_worktree": "Own worktree",
  "newsession.path": "Path",
  "newsession.pick_missing": "Recommendation unavailable. Check the model.",
  "newsession.plan_task": "Planning",
  "newsession.preview_unavailable": "Preview unavailable",
  "newsession.prompt_optional": "Prompt (optional)",
  "newsession.provider_name": "Provider name",
  "newsession.remove_entry": "Remove {id}",
  "newsession.replace_existing_provider": "replace the existing provider in pi",
  "newsession.setup_incomplete":
    "Project set up but not ready: {detail}. No run was started — after clarifying, press “Start” again.",
  "newsession.start": "Start",
  "newsession.start_anyway_untouched":
    "Start anyway — these changes stay untouched and do not count as the session's work.",
  "newsession.stop_or_choose": ") — end it first or choose “Own worktree”.",
  "newsession.this_suffix": " (this one)",
  "newsession.tools_run_unasked": ": tools run unprompted, without asking you.",
  "newsession.type_path_note":
    ") — type a path; a folder that is still missing gets created at start",
  "newsession.unsaved_changes_in_project": "Unsaved changes in the project (",
  "newsession.was_replaced": "” was replaced.",
  "newsession.workplace_direct": "Workplace: directly in the folder",
  "newsession.workplace_worktree": "Workplace: worktree",
  "newsession.worktree_base": "Worktree start base",
  "newsession.worktree_base_local": "Current state of the project folder (local HEAD)",
  "newsession.worktree_base_origin": "origin/{branch} — freshly fetched, clean start",
  "newsession.worktree_separates_files_only":
    "A worktree separates only Git files — not process or network rights. What the agent may do is governed by the mode (“Mode” / harness sandbox), independently of that.",
  "newsession.worktree_suffix": " — worktree",
  "newsession.writes_pi_models_json":
    "Writes into pi's models.json (with a backup beforehand). Other providers there stay untouched; pi reloads the file when the model picker opens.",
};

const catalogs = { de, en };

export type NewSessionI18nKey = keyof typeof de;
export type NewSessionI18nPattern = `new-session.${string}` | `newsession.${string}`;

export function tNewSession(key: NewSessionI18nKey, params?: I18nParams): string {
  return translate(catalogs, key, params);
}

export function tNewSessionDynamic(key: NewSessionI18nPattern, params?: I18nParams): string {
  return translate(catalogs, key, params);
}
