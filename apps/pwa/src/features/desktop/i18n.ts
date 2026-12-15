/**
 * Feature-Texte Desktop — generiert (EPIC-P112 T112.60 / R6, T112.104).
 * Quelle: scripts/i18n-catalog/features.json — nicht von Hand pflegen.
 * tDesktop(key): Schlüssel geprüft vom Compiler. tDesktopDynamic(key): zur Laufzeit gebildete
 * Schlüssel, nur im Namensraum des Eigentümers. Gemeinsame Texte (common) bleiben bei shared `t`.
 */
// shared `t` gereicht: eine Importzeile für eigene und gemeinsame Texte.
import { translate, t, type I18nParams } from "../../shared/i18n/index.ts";
export { t };

const de = {
  "desktop.SKIP":
    "node apps/hubctl/src/cli.ts token issue companion:mein-pc > ~/.config/ancientvoid/companion.token\nnode apps/companion/src/cli.ts run --hub http://127.0.0.1:7373",
  "desktop.estop_active":
    "Not-Stopp am PC aktiv — dort mit „ancientvoid-companion resume“ freigeben.",
  "desktop.estop_hint":
    "Not-Stopp am PC: „ancientvoid-companion stop“ (z. B. auf Super+Shift+Esc legen).",
  "desktop.no_pc_set_up": "Kein PC verbunden. So richtest du den Companion ein (auf dem PC):",
  "desktop.pc": "PC",
  "desktop.pc_locked": "Bildschirm am PC gesperrt.",
  "desktop.replace": "Ersetzen",
  "desktop.select_replace": "Feldinhalt markieren (Strg+A) und ersetzen",
  "desktop.target": "Ziel:",
  "desktop.targeted_paste":
    "Gezielt einfügen (Clipboard vorübergehend ersetzen; Clipboard-Manager können den Text übernehmen. Paste gilt fürs angezeigte Fenster.)",
  "desktop.text_for_pc": "Text für den PC",
  "desktop.text_locked":
    "Text bleibt gesperrt, bis du das adressierte Einfügen ausdrücklich einschaltest. Normale Hyprland-Tasten würden dem Fokus folgen.",
  "desktop.text_typed_pc": "Text, der am PC ins fokussierte Feld getippt wird",
  "desktop.type": "Eintippen",
} as const;

const en: Record<keyof typeof de, string> = {
  "desktop.SKIP": "",
  "desktop.estop_active":
    "E-stop on the PC active — release it there with “ancientvoid-companion resume”.",
  "desktop.estop_hint":
    "E-stop on the PC: “ancientvoid-companion stop” (e.g. bind it to Super+Shift+Esc).",
  "desktop.no_pc_set_up": "No PC connected. Set up the companion like this (on the PC):",
  "desktop.pc": "PC",
  "desktop.pc_locked": "Screen locked on the PC.",
  "desktop.replace": "Replace",
  "desktop.select_replace": "Select field content (Ctrl+A) and replace",
  "desktop.target": "Target: ",
  "desktop.targeted_paste":
    "Targeted paste (temporarily replaces the clipboard; clipboard managers may pick the text up. Paste applies to the window being shown.)",
  "desktop.text_for_pc": "Text for the PC",
  "desktop.text_locked":
    "Text stays locked until you explicitly enable targeted paste. Normal Hyprland keys would follow the focus.",
  "desktop.text_typed_pc": "Text typed into the focused field on the PC",
  "desktop.type": "Type",
};

const catalogs = { de, en };

export type DesktopI18nKey = keyof typeof de;
export type DesktopI18nPattern = `desktop.${string}`;

export function tDesktop(key: DesktopI18nKey, params?: I18nParams): string {
  return translate(catalogs, key, params);
}

export function tDesktopDynamic(key: DesktopI18nPattern, params?: I18nParams): string {
  return translate(catalogs, key, params);
}
