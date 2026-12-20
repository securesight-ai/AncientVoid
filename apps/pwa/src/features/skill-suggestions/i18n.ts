/**
 * Feature-Texte SkillSuggestions — generiert (EPIC-P112 T112.60 / R6, T112.104).
 * Quelle: scripts/i18n-catalog/features.json — nicht von Hand pflegen.
 * tSkillSuggestions(key): Schlüssel geprüft vom Compiler. tSkillSuggestionsDynamic(key): zur Laufzeit gebildete
 * Schlüssel, nur im Namensraum des Eigentümers. Gemeinsame Texte (common) bleiben bei shared `t`.
 */
// shared `t` gereicht: eine Importzeile für eigene und gemeinsame Texte.
import { translate, t, type I18nParams } from "../../shared/i18n/index.ts";
export { t };

const de = {
  "skill-suggestions.create": "Anlegen",
  "skill-suggestions.dismiss": "Nicht mehr vorschlagen",
  "skill-suggestions.dismiss_failed": "Ablehnen fehlgeschlagen.",
  "skill-suggestions.extend": "Ergänzen",
  "skill-suggestions.frequency": "mindestens {hits}-mal in {sessions} Sessions",
  "skill-suggestions.last_seen": "Zuletzt gelaufen",
  "skill-suggestions.less": "Weniger",
  "skill-suggestions.order_create":
    "Leg einen Skill für einen wiederkehrenden Ablauf an.\n\nAblauf (mindestens {hits}-mal in {sessions} Sessions):\n{steps}\n\nSchaue zuerst, ob es im Projekt dafür schon etwas gibt. Lege den Skill dann im Skill-Ordner des Projekts an: Name, Beschreibung, wann er hilft, und die Schritte.",
  "skill-suggestions.order_extend":
    "Ergänze den Skill „{skill}“ um einen wiederkehrenden Ablauf.\n\nAblauf (mindestens {hits}-mal in {sessions} Sessions):\n{steps}\n\nSchaue, was der Skill schon deckt, und ergänze nur das Fehlende.",
  "skill-suggestions.script_name": "Vorgeschlagener Name",
  "skill-suggestions.skill": "Passt zum Skill",
  "skill-suggestions.title": "Skill-Vorschlag",
  "skill-suggestions.unreachable": "Skill-Vorschläge nicht ladbar.",
  "skill-suggestions.view": "Ansehen",
} as const;

const en: Record<keyof typeof de, string> = {
  "skill-suggestions.create": "Create",
  "skill-suggestions.dismiss": "Don't suggest again",
  "skill-suggestions.dismiss_failed": "Dismissing failed.",
  "skill-suggestions.extend": "Extend",
  "skill-suggestions.frequency": "at least {hits} times in {sessions} sessions",
  "skill-suggestions.last_seen": "Last run",
  "skill-suggestions.less": "Less",
  "skill-suggestions.order_create":
    "Create a skill for a recurring procedure.\n\nProcedure (at least {hits} times in {sessions} sessions):\n{steps}\n\nFirst check whether the project already has something for it. Then create the skill in the project's skill folder: name, description, when it helps, and the steps.",
  "skill-suggestions.order_extend":
    "Extend the skill “{skill}” with a recurring procedure.\n\nProcedure (at least {hits} times in {sessions} sessions):\n{steps}\n\nCheck what the skill already covers and add only what is missing.",
  "skill-suggestions.script_name": "Suggested name",
  "skill-suggestions.skill": "Matches the skill",
  "skill-suggestions.title": "Skill suggestion",
  "skill-suggestions.unreachable": "Skill suggestions could not be loaded.",
  "skill-suggestions.view": "View",
};

const catalogs = { de, en };

export type SkillSuggestionsI18nKey = keyof typeof de;
export type SkillSuggestionsI18nPattern = `skill-suggestions.${string}`;

export function tSkillSuggestions(key: SkillSuggestionsI18nKey, params?: I18nParams): string {
  return translate(catalogs, key, params);
}

export function tSkillSuggestionsDynamic(key: SkillSuggestionsI18nPattern, params?: I18nParams): string {
  return translate(catalogs, key, params);
}
