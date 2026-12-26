/**
 * Feature-Texte Mockups — generiert (EPIC-P112 T112.60 / R6, T112.104).
 * Quelle: scripts/i18n-catalog/features.json — nicht von Hand pflegen.
 * tMockups(key): Schlüssel geprüft vom Compiler. tMockupsDynamic(key): zur Laufzeit gebildete
 * Schlüssel, nur im Namensraum des Eigentümers. Gemeinsame Texte (common) bleiben bei shared `t`.
 */
// shared `t` gereicht: eine Importzeile für eigene und gemeinsame Texte.
import { translate, t, type I18nParams } from "../../shared/i18n/index.ts";
export { t };

const de = {
  "mockups.back": "Zurück zur Liste",
  "mockups.checks": "Prüfung",
  "mockups.checks_age": "Prüfbericht vom {at}",
  "mockups.checks_none":
    "Noch nicht geprüft — im Projekt `hubctl mockup verify <id>` ausführen.",
  "mockups.checks_render_missing":
    "Render-Prüfung nicht gelaufen: {reason}. Kein Grün ohne Messung.",
  "mockups.checks_review":
    "Frische Durchsicht: Floor {floor} · Reflex {reflex} · Finish {finish}",
  "mockups.checks_screen_clean": "Für diesen Screen sind keine offenen Befunde gemeldet.",
  "mockups.choose_project": "Projekt wählen, um seine Entwürfe zu sehen.",
  "mockups.choose_project_option": "Projekt wählen …",
  "mockups.components": "Komponenten",
  "mockups.components_cached": "Stand {at}",
  "mockups.components_chosen": "Im Plan gewählt:",
  "mockups.components_error": "Suche fehlgeschlagen: {error}",
  "mockups.components_license_unknown": "Lizenz unbekannt",
  "mockups.components_none": "Keine Treffer.",
  "mockups.components_query": "Suchbegriff",
  "mockups.components_search": "Suchen",
  "mockups.copy_not_allowed": "nicht erlaubt",
  "mockups.decide": "Diese Variante nehmen",
  "mockups.decide_error": "Entscheidung nicht gespeichert: {error}",
  "mockups.decide_floor":
    "Achtung: {count} Floor-Befund(e) offen — Entscheidung bleibt möglich.",
  "mockups.decide_saved": "Entscheidung festgehalten.",
  "mockups.decided": "entschieden",
  "mockups.device": "Gerät",
  "mockups.device_custom": "Eigene Breite",
  "mockups.fidelity": "Fassung",
  "mockups.fidelity_hi": "Ausgearbeitet",
  "mockups.fidelity_lo": "Wireframe",
  "mockups.floor": "Floor-Befunde: {count}",
  "mockups.font": "Schrift",
  "mockups.frame_size": "{width} × {height} px, Anzeige {percent} %",
  "mockups.iframe_title": "Entwurf {name}",
  "mockups.limits": "Breitengrenzen im Entwurf: {limits} — hier gilt: {active}",
  "mockups.limits_none": "keine",
  "mockups.load_error": "Entwürfe nicht lesbar: {error}",
  "mockups.loading": "Entwürfe werden geladen …",
  "mockups.mode": "Ansicht",
  "mockups.mode_compare": "Vergleich",
  "mockups.mode_frame": "Rahmen",
  "mockups.mode_multi": "Nebeneinander",
  "mockups.mode_real": "Echt",
  "mockups.mode_real_hint":
    "Echt: der Entwurf füllt den Bildschirm ohne Rahmen — so siehst du ihn am Gerät selbst in Originalgröße.",
  "mockups.no_file": "Für diese Auswahl gibt es keine Datei.",
  "mockups.none":
    "Noch keine Entwürfe in diesem Projekt (docs/mockups/). Starte eine Session mit dem Skill „mockup“, um einen anzulegen.",
  "mockups.not_verified": "ungeprüft",
  "mockups.note_add": "Anmerkung hinzufügen",
  "mockups.note_context": "{screen}, Variante {variant}, {width} px",
  "mockups.note_placeholder":
    "Was soll anders werden? (gilt für diesen Screen, diese Variante und diese Breite)",
  "mockups.note_remove": "Anmerkung entfernen",
  "mockups.notes": "Anmerkungen",
  "mockups.notes_copy": "Text kopieren",
  "mockups.notes_error": "Nicht gesendet: {error}",
  "mockups.notes_no_session":
    "Keine Session verknüpft (session in design-plan.json) — der Text lässt sich kopieren.",
  "mockups.notes_preview": "Vorschau: das geht an den Agenten",
  "mockups.notes_send": "An Agent senden",
  "mockups.notes_sent": "Gesendet.",
  "mockups.open_decision": "offen",
  "mockups.open_on_device":
    "Auf Handy oder Tablet öffnen: {url} — in der PWA mit demselben Hub, dann Modus „Echt“. Es gibt keinen öffentlichen Link; die Anmeldung am Hub bleibt nötig.",
  "mockups.problems": "Der Plan ist fehlerhaft:",
  "mockups.project": "Projekt",
  "mockups.prototype": "Prototyp — Pfad:",
  "mockups.prototype_back": "Zurück",
  "mockups.render_error": "Entwurf nicht ladbar: {error}",
  "mockups.render_unresolved":
    "{count} Verweise im Entwurf wurden nicht eingebettet (Netz und fremde Dateien sind gesperrt).",
  "mockups.rendering": "Entwurf wird geladen …",
  "mockups.rotate": "Drehen",
  "mockups.scheme": "Darstellung",
  "mockups.scheme_auto": "System",
  "mockups.scheme_dark": "Dunkel",
  "mockups.scheme_light": "Hell",
  "mockups.screen": "Screen",
  "mockups.screens": "{count} Screens",
  "mockups.single_hint": "Einzeldatei ohne Plan — nur die Ansicht, keine Varianten.",
  "mockups.stale": "Stand von {time}",
  "mockups.stand": "Stand",
  "mockups.stand_changed": "{count} neu/geändert",
  "mockups.stand_main": "Haupt-Checkout ({branch})",
  "mockups.stand_sets": "{count} Entwürfe",
  "mockups.status_invalid": "Plan fehlerhaft",
  "mockups.status_ok": "gültig",
  "mockups.status_single": "Einzeldatei",
  "mockups.tier_finish": "Finish {count}",
  "mockups.tier_floor": "Floor {count}",
  "mockups.tier_reflex": "Reflex {count}",
  "mockups.unknown_fields": "Unbekannte Felder: {fields}",
  "mockups.variant": "Variante",
  "mockups.variants": "{count} Varianten",
  "mockups.width": "Breite in Pixeln",
} as const;

const en: Record<keyof typeof de, string> = {
  "mockups.back": "Back to list",
  "mockups.checks": "Checks",
  "mockups.checks_age": "Report from {at}",
  "mockups.checks_none": "Not checked yet — run `hubctl mockup verify <id>` in the project.",
  "mockups.checks_render_missing":
    "Render check did not run: {reason}. No green without a measurement.",
  "mockups.checks_review": "Fresh review: floor {floor} · reflex {reflex} · finish {finish}",
  "mockups.checks_screen_clean": "No open findings reported for this screen.",
  "mockups.choose_project": "Choose a project to see its mockups.",
  "mockups.choose_project_option": "Choose project …",
  "mockups.components": "Components",
  "mockups.components_cached": "as of {at}",
  "mockups.components_chosen": "Chosen in the plan:",
  "mockups.components_error": "Search failed: {error}",
  "mockups.components_license_unknown": "license unknown",
  "mockups.components_none": "No results.",
  "mockups.components_query": "Search term",
  "mockups.components_search": "Search",
  "mockups.copy_not_allowed": "not allowed",
  "mockups.decide": "Pick this variant",
  "mockups.decide_error": "Decision not saved: {error}",
  "mockups.decide_floor": "Note: {count} floor finding(s) open — you can still decide.",
  "mockups.decide_saved": "Decision recorded.",
  "mockups.decided": "decided",
  "mockups.device": "Device",
  "mockups.device_custom": "Custom width",
  "mockups.fidelity": "Fidelity",
  "mockups.fidelity_hi": "Detailed",
  "mockups.fidelity_lo": "Wireframe",
  "mockups.floor": "Floor findings: {count}",
  "mockups.font": "Text size",
  "mockups.frame_size": "{width} × {height} px, shown at {percent} %",
  "mockups.iframe_title": "Mockup {name}",
  "mockups.limits": "Breakpoints in the mockup: {limits} — applying here: {active}",
  "mockups.limits_none": "none",
  "mockups.load_error": "Mockups unreadable: {error}",
  "mockups.loading": "Loading mockups …",
  "mockups.mode": "View",
  "mockups.mode_compare": "Compare",
  "mockups.mode_frame": "Frame",
  "mockups.mode_multi": "Side by side",
  "mockups.mode_real": "Real",
  "mockups.mode_real_hint":
    "Real: the mockup fills the screen without a frame — this is how you see it on the device itself at original size.",
  "mockups.no_file": "There is no file for this selection.",
  "mockups.none":
    "No mockups in this project yet (docs/mockups/). Start a session with the “mockup” skill to create one.",
  "mockups.not_verified": "not verified",
  "mockups.note_add": "Add note",
  "mockups.note_context": "{screen}, variant {variant}, {width} px",
  "mockups.note_placeholder":
    "What should change? (applies to this screen, variant and width)",
  "mockups.note_remove": "Remove note",
  "mockups.notes": "Notes",
  "mockups.notes_copy": "Copy text",
  "mockups.notes_error": "Not sent: {error}",
  "mockups.notes_no_session":
    "No session linked (session in design-plan.json) — you can copy the text.",
  "mockups.notes_preview": "Preview: this goes to the agent",
  "mockups.notes_send": "Send to agent",
  "mockups.notes_sent": "Sent.",
  "mockups.open_decision": "open",
  "mockups.open_on_device":
    "Open on phone or tablet: {url} — in the PWA on the same hub, then “Real” mode. There is no public link; signing in to the hub is still required.",
  "mockups.problems": "The plan is invalid:",
  "mockups.project": "Project",
  "mockups.prototype": "Prototype — path:",
  "mockups.prototype_back": "Back",
  "mockups.render_error": "Mockup could not be loaded: {error}",
  "mockups.render_unresolved":
    "{count} references in the mockup were not embedded (network and foreign files are blocked).",
  "mockups.rendering": "Loading mockup …",
  "mockups.rotate": "Rotate",
  "mockups.scheme": "Appearance",
  "mockups.scheme_auto": "System",
  "mockups.scheme_dark": "Dark",
  "mockups.scheme_light": "Light",
  "mockups.screen": "Screen",
  "mockups.screens": "{count} screens",
  "mockups.single_hint": "Single file without a plan — view only, no variants.",
  "mockups.stale": "As of {time}",
  "mockups.stand": "Checkout",
  "mockups.stand_changed": "{count} new/changed",
  "mockups.stand_main": "Main checkout ({branch})",
  "mockups.stand_sets": "{count} mockups",
  "mockups.status_invalid": "plan invalid",
  "mockups.status_ok": "valid",
  "mockups.status_single": "single file",
  "mockups.tier_finish": "Finish {count}",
  "mockups.tier_floor": "Floor {count}",
  "mockups.tier_reflex": "Reflex {count}",
  "mockups.unknown_fields": "Unknown fields: {fields}",
  "mockups.variant": "Variant",
  "mockups.variants": "{count} variants",
  "mockups.width": "Width in pixels",
};

const catalogs = { de, en };

export type MockupsI18nKey = keyof typeof de;
export type MockupsI18nPattern = `mockups.${string}`;

export function tMockups(key: MockupsI18nKey, params?: I18nParams): string {
  return translate(catalogs, key, params);
}

export function tMockupsDynamic(key: MockupsI18nPattern, params?: I18nParams): string {
  return translate(catalogs, key, params);
}
