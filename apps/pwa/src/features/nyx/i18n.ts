/**
 * Feature-Texte Nyx — generiert (EPIC-P112 T112.60 / R6, T112.104).
 * Quelle: scripts/i18n-catalog/features.json — nicht von Hand pflegen.
 * tNyx(key): Schlüssel geprüft vom Compiler. tNyxDynamic(key): zur Laufzeit gebildete
 * Schlüssel, nur im Namensraum des Eigentümers. Gemeinsame Texte (common) bleiben bei shared `t`.
 */
// shared `t` gereicht: eine Importzeile für eigene und gemeinsame Texte.
import { translate, t, type I18nParams } from "../../shared/i18n/index.ts";
export { t };

const de = {
  "nyx.answer_failed": "Antwort fehlgeschlagen",
  "nyx.approval.one": "Eine Freigabe wartet auf dich.",
  "nyx.approval.other": "{count} Freigaben warten auf dich.",
  "nyx.companion_active": "Aktive Figur",
  "nyx.companion_error":
    "Speichern oder Öffnen fehlgeschlagen. Prüfe Dateiformat, Bildmaße, Anzahl und freien Browserspeicher.",
  "nyx.companion_export": "ZIP exportieren",
  "nyx.companion_guide": "Anleitung und Vorlage",
  "nyx.companion_instructions":
    "Zeichne deine Figur auf transparentem Grund in 64 × 64 Pixeln. Verwende pro Zeile ein einzelnes PNG, alle Einzelbilder in Reihenfolge oder einen waagerechten PNG-Streifen. Ein Einzelbild wird wiederholt. Prüfe jede Bewegung und wähle 50 bis 2000 ms je Bild.",
  "nyx.companion_name": "Name",
  "nyx.companion_prompt":
    "Beispielprompt für eigene Bilder: Kleine blaue Eule in Pixelkunst, transparente Fläche, gleiche Position und Größe in sieben Bildern von links nach rechts, blinzelt und atmet ruhig. Für andere Zustände Bewegung und Anzahl anpassen.",
  "nyx.companion_remove": "Entfernen",
  "nyx.companion_reset": "Zurück zu Nyx",
  "nyx.companion_save": "Speichern und aktivieren",
  "nyx.companion_states": "Ruhe|Zuhören|Freigabe|Arbeit|Erfolg|Fehler|Offline",
  "nyx.companion_template": "Vorlage herunterladen",
  "nyx.companion_title": "Companions",
  "nyx.companion_upload": "ZIP importieren",
  "nyx.companion_zip":
    "Die Vorlage enthält companion.json, atlas.png (2112 × 64) und preview.png (64 × 64). Ersetze beide PNGs, ändere Name und ms in der JSON-Datei und packe nur die drei Dateien ohne Ordner als ZIP bis 1 MiB. Alternativ hier bearbeiten und exportieren. Speicherung in diesem Browser.",
  "nyx.decide_in_session": "In der Session entscheiden",
  "nyx.help.one": "Eine Session braucht Hilfe.",
  "nyx.help.other": "{count} Sessions brauchen Hilfe.",
  "nyx.needs_passkey": "Braucht deinen Passkey.",
  "nyx.needs_reason": "Braucht eine Begründung.",
  "nyx.nothing_waits": "Nichts wartet auf dich.",
  "nyx.nyx": "Nyx",
  "nyx.offline": "Ich erreiche den Hub nicht.",
  "nyx.question.one": "Ein Agent hat eine Frage.",
  "nyx.question.other": "{count} Agenten haben Fragen.",
  "nyx.quiet": "Alles ruhig.",
  "nyx.working.one": "Eine Session arbeitet.",
  "nyx.working.other": "{count} Sessions arbeiten.",
} as const;

const en: Record<keyof typeof de, string> = {
  "nyx.answer_failed": "Answer failed",
  "nyx.approval.one": "One approval is waiting for you.",
  "nyx.approval.other": "{count} approvals are waiting for you.",
  "nyx.companion_active": "Active companion",
  "nyx.companion_error":
    "Could not save or open. Check file format, dimensions, frame count and browser storage.",
  "nyx.companion_export": "Export ZIP",
  "nyx.companion_guide": "Guide and template",
  "nyx.companion_instructions":
    "Draw a transparent 64 × 64 character. For each row select one PNG, all frames in order or a horizontal PNG strip. A single frame repeats. Preview each motion and choose 50 to 2000 ms per frame.",
  "nyx.companion_name": "Name",
  "nyx.companion_prompt":
    "Sample image prompt: Small blue pixel-art owl on a transparent background, fixed position and size across seven frames from left to right, blinking and breathing. Adjust motion and count for other states.",
  "nyx.companion_remove": "Remove",
  "nyx.companion_reset": "Reset to Nyx",
  "nyx.companion_save": "Save and activate",
  "nyx.companion_states": "Idle|Listening|Approval|Working|Success|Error|Offline",
  "nyx.companion_template": "Download template",
  "nyx.companion_title": "Companions",
  "nyx.companion_upload": "Import ZIP",
  "nyx.companion_zip":
    "The template contains companion.json, atlas.png (2112 × 64) and preview.png (64 × 64). Replace the images, edit name and ms in JSON and zip just these files without a folder, up to 1 MiB. Or edit and export here. Saved in this browser.",
  "nyx.decide_in_session": "Decide in the session",
  "nyx.help.one": "A session needs help.",
  "nyx.help.other": "{count} sessions need help.",
  "nyx.needs_passkey": "Needs your passkey.",
  "nyx.needs_reason": "Needs a reason.",
  "nyx.nothing_waits": "Nothing is waiting for you.",
  "nyx.nyx": "Nyx",
  "nyx.offline": "I cannot reach the hub.",
  "nyx.question.one": "An agent has a question.",
  "nyx.question.other": "{count} agents have questions.",
  "nyx.quiet": "All quiet.",
  "nyx.working.one": "A session is working.",
  "nyx.working.other": "{count} sessions are working.",
};

const catalogs = { de, en };

export type NyxI18nKey = keyof typeof de;
export type NyxI18nPattern = `nyx.${string}`;

export function tNyx(key: NyxI18nKey, params?: I18nParams): string {
  return translate(catalogs, key, params);
}

export function tNyxDynamic(key: NyxI18nPattern, params?: I18nParams): string {
  return translate(catalogs, key, params);
}
