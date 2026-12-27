/**
 * Feature-Texte Composer — generiert (EPIC-P112 T112.60 / R6, T112.104).
 * Quelle: scripts/i18n-catalog/features.json — nicht von Hand pflegen.
 * tComposer(key): Schlüssel geprüft vom Compiler. tComposerDynamic(key): zur Laufzeit gebildete
 * Schlüssel, nur im Namensraum des Eigentümers. Gemeinsame Texte (common) bleiben bei shared `t`.
 */
// shared `t` gereicht: eine Importzeile für eigene und gemeinsame Texte.
import { translate, t, type I18nParams } from "../../shared/i18n/index.ts";
export { t };

const de = {
  "composer.adapt": "Anpassen",
  "composer.adapter_no_direct":
    "Dieser Adapter übernimmt den Eintrag nicht direkt. Der Name kommt in den Prompt.",
  "composer.add_skill_agent": "+ Skill/Agent",
  "composer.apply_improved": "Verbessertes übernehmen",
  "composer.base_skill_readonly":
    "Basis-Skill — hier nur lesbar. Eine Anpassung gehört als Projekt-Erweiterung ins Projekt.",
  "composer.choose_skill": "Skill oder Agent wählen",
  "composer.clear_input": "Eingabe leeren",
  "composer.commands": "Commands",
  "composer.compaction_unavailable": "/compact ist hier nicht verfügbar.",
  "composer.create_anyway": "Trotzdem neu anlegen",
  "composer.current_content": "Aktueller Inhalt ·",
  "composer.draft": "Entwurf",
  "composer.edit_file": "Datei bearbeiten",
  "composer.enlarge_input": "Eingabe groß machen",
  "composer.file_changed":
    "Die Datei wurde inzwischen geändert. Aktueller Stand ist geladen — Änderung erneut prüfen.",
  "composer.file_unreadable": "Datei nicht lesbar",
  "composer.history_button": "Verlauf",
  "composer.history_empty": "Auf diesem Gerät noch keine eigene Eingabe.",
  "composer.history_hint": "↑ eigene letzte Eingabe, ↓ vorwärts, Esc zurück zum Entwurf",
  "composer.history_label": "Eigene Eingaben dieser Sitzung",
  "composer.improve": "Verbessern",
  "composer.improve_failed": "Verbessern fehlgeschlagen",
  "composer.improve_title":
    "Prompt verbessern (lokales Modell zuerst, sonst Kontingent des Adapters)",
  "composer.improved": "Verbessert",
  "composer.maximize_input": "Eingabe maximieren",
  "composer.new_instead": "Neu statt Anpassen.",
  "composer.no_skills_found": "Keine Skills/Agents in diesem Projekt gefunden.",
  "composer.not_available": "Für diesen Adapter nicht verfügbar",
  "composer.original": "Original",
  "composer.project_loading": "Projekt wird noch geladen …",
  "composer.prompt_being_improved": "Prompt wird verbessert",
  "composer.recommend_failed": "Empfehlung fehlgeschlagen",
  "composer.recommend_kind": "Empfehlung · {kind}",
  "composer.remove_source": "Quelle entfernen: {label}",
  "composer.save_failed": "Speichern fehlgeschlagen",
  "composer.save_file": "Datei speichern",
  "composer.saved_path": "Gespeichert: {path}",
  "composer.send_hint": "⌘/Ctrl+Enter senden",
  "composer.send_original": "Original senden",
  "composer.send_with": "Senden mit …",
  "composer.send_without_skill": "Ohne Skill/Agent senden",
  "composer.sent_with_next": "Mitgesendet beim nächsten Absenden (",
  "composer.set_default": "Als Standard",
  "composer.shell_hint":
    "Wird als Befehl im Arbeitsordner der Session ausgeführt — nicht an den Agenten gesendet. Ein „!“ ohne Leerzeichen dahinter bleibt ein Prompt.",
  "composer.shrink_input": "Eingabe verkleinern",
  "composer.skills_load_failed": "Skills konnten nicht geladen werden",
  "composer.skills_unavailable": "Skills/Agents: für diesen Adapter nicht verfügbar",
  "composer.suggest_adjustment": "Anpassung vorschlagen",
  "composer.suggest_failed": "Vorschlag fehlgeschlagen",
  "composer.suggestion_adjust": "Vorhanden · {kind} anpassen",
  "composer.suggestion_create": "Vorschlag · {kind} anlegen",
  "composer.suggestion_engine": "Vorschlag {engine}{skipped}",
  "composer.suggestion_no_draft": "Vorschlag hat keinen Entwurf",
  "composer.unmaximize_input": "Eingabe wieder verkleinern",
  "composer.use": "Nutzen",
  "composer.use_applies":
    "Nutzen gilt für diesen Prompt. Als Standard merkt sie fürs Projekt.",
  "composer.use_creates_file":
    "Nutzen legt die Datei an und nimmt sie für diesen Prompt. Als Standard merkt sie fürs Projekt.",
  "composer.view_source": "Quelle ansehen: {label}",
  "composer.workflow": "Workflow",
  "composer.workflow_no_call":
    "Workflows haben keinen Adapter-Aufruf. Der Name kommt in den Prompt.",
} as const;

const en: Record<keyof typeof de, string> = {
  "composer.adapt": "Customize",
  "composer.adapter_no_direct":
    "This adapter does not take the entry directly. The name goes into the prompt.",
  "composer.add_skill_agent": "+ Skill/Agent",
  "composer.apply_improved": "Apply improved version",
  "composer.base_skill_readonly":
    "Base skill — read-only here. A customization belongs in the project as a project extension.",
  "composer.choose_skill": "Choose skill or agent",
  "composer.clear_input": "Clear input",
  "composer.commands": "Commands",
  "composer.compaction_unavailable": "/compact is unavailable here.",
  "composer.create_anyway": "Create anyway",
  "composer.current_content": "Current content ·",
  "composer.draft": "Draft",
  "composer.edit_file": "Edit file",
  "composer.enlarge_input": "Enlarge input",
  "composer.file_changed":
    "The file changed in the meantime. Current state loaded — check the change again.",
  "composer.file_unreadable": "File not readable",
  "composer.history_button": "History",
  "composer.history_empty": "No prompt of yours on this device yet.",
  "composer.history_hint": "↑ your last prompt, ↓ forward, Esc back to your draft",
  "composer.history_label": "Your prompts in this session",
  "composer.improve": "Improve",
  "composer.improve_failed": "Improve failed",
  "composer.improve_title": "Improve prompt (local model first, otherwise adapter quota)",
  "composer.improved": "Improved",
  "composer.maximize_input": "Maximize input",
  "composer.new_instead": "New instead of adjust.",
  "composer.no_skills_found": "No skills/agents found in this project.",
  "composer.not_available": "Not available for this adapter",
  "composer.original": "Original",
  "composer.project_loading": "Project is still loading …",
  "composer.prompt_being_improved": "Prompt is being improved",
  "composer.recommend_failed": "Recommendation failed",
  "composer.recommend_kind": "Recommendation · {kind}",
  "composer.remove_source": "Remove source: {label}",
  "composer.save_failed": "Save failed",
  "composer.save_file": "Save file",
  "composer.saved_path": "Saved: {path}",
  "composer.send_hint": "⌘/Ctrl+Enter to send",
  "composer.send_original": "Send original",
  "composer.send_with": "Send with …",
  "composer.send_without_skill": "Send without skill/agent",
  "composer.sent_with_next": "Sent with the next submission (",
  "composer.set_default": "As default",
  "composer.shell_hint":
    "Runs as a command in the session’s working directory — not sent to the agent. A “!” with no space after it stays a prompt.",
  "composer.shrink_input": "Shrink input",
  "composer.skills_load_failed": "Could not load skills",
  "composer.skills_unavailable": "Skills/agents: not available for this adapter",
  "composer.suggest_adjustment": "Suggest adjustment",
  "composer.suggest_failed": "Suggestion failed",
  "composer.suggestion_adjust": "Existing · adjust {kind}",
  "composer.suggestion_create": "Suggestion · create {kind}",
  "composer.suggestion_engine": "Suggestion {engine}{skipped}",
  "composer.suggestion_no_draft": "Suggestion has no draft",
  "composer.unmaximize_input": "Restore input size",
  "composer.use": "Use",
  "composer.use_applies":
    "Use applies to this prompt. As default it remembers it for the project.",
  "composer.use_creates_file":
    "Use creates the file and includes it in this prompt. As default it remembers it for the project.",
  "composer.view_source": "View source: {label}",
  "composer.workflow": "Workflow",
  "composer.workflow_no_call":
    "Workflows have no adapter call. The name goes into the prompt.",
};

const catalogs = { de, en };

export type ComposerI18nKey = keyof typeof de;
export type ComposerI18nPattern = `composer.${string}`;

export function tComposer(key: ComposerI18nKey, params?: I18nParams): string {
  return translate(catalogs, key, params);
}

export function tComposerDynamic(key: ComposerI18nPattern, params?: I18nParams): string {
  return translate(catalogs, key, params);
}
