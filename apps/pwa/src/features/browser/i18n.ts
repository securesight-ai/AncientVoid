/**
 * Feature-Texte Browser — generiert (EPIC-P112 T112.60 / R6, T112.104).
 * Quelle: scripts/i18n-catalog/features.json — nicht von Hand pflegen.
 * tBrowser(key): Schlüssel geprüft vom Compiler. tBrowserDynamic(key): zur Laufzeit gebildete
 * Schlüssel, nur im Namensraum des Eigentümers. Gemeinsame Texte (common) bleiben bei shared `t`.
 */
// shared `t` gereicht: eine Importzeile für eigene und gemeinsame Texte.
import { translate, t, type I18nParams } from "../../shared/i18n/index.ts";
export { t };

const de = {
  "browser.address": "Adresse",
  "browser.as_of": "Stand",
  "browser.attach_element_screenshot": "Screenshot des Elements anhängen",
  "browser.back": "Zurück",
  "browser.browser_close": "Browser schließen",
  "browser.browser_closed":
    "Der Browser ist geschlossen. Adresse eingeben und „Browser starten“.",
  "browser.browser_host":
    "Der Browser läuft auf dem Host der Session. Für Sessions anderer Maschinen ist er in dieser Version nicht erreichbar.",
  "browser.browser_own_window": "Browser in eigenes Fenster",
  "browser.browser_unavailable": "Browser nicht verfügbar:",
  "browser.browser_workspace": "Browser-Arbeitsplatz",
  "browser.desktop_size": "Desktop 1280×800",
  "browser.focus_session_first":
    "Zuerst eine Session fokussieren — der Browser gehört zu ihrem Workspace.",
  "browser.forward": "Vor",
  "browser.frame_only": "Frame: nur das Frame-Element, sein Inhalt wird nicht ausgelesen.",
  "browser.host_window_size": "Fenstergröße des Host-Browsers — kein Gerätesimulator",
  "browser.image_loading": "Bild wird geladen …",
  "browser.into_composer": "In den Composer",
  "browser.narrow_size": "Schmal 390×844",
  "browser.no_errors": "Keine Console-/Netzfehler.",
  "browser.no_runs": "Noch keine Testläufe.",
  "browser.no_shared_target":
    "Kein freigegebenes Ziel: der Workspace hat keinen laufenden Service (Manifest) und es sind keine browserOrigins konfiguriert.",
  "browser.note_element": "Anmerkung zum Element",
  "browser.offline_last": "Offline — letztes Bild mit Zeitstempel, Eingabe gesperrt.",
  "browser.operate": "Bedienen",
  "browser.path_or_port": "/pfad oder http://127.0.0.1:PORT/",
  "browser.preview": "Vorschau",
  "browser.reachable": "Erreichbar:",
  "browser.registered_steps":
    "Registrierte Schritte (goto, click, fill, expectText, expectVisible, expectUrl) — kein freier Code. Der Test läuft in einem eigenen Kontext, getrennt von deinem Browser. Ein „/pfad“ gilt relativ zum ersten freigegebenen Dienst.",
  "browser.reload": "Neu laden",
  "browser.screenshot": "Screenshot",
  "browser.scroll_down": "Runterscrollen",
  "browser.scroll_up": "Hochscrollen",
  "browser.secret_field": "Passwort-/Secret-Feld: Text und Styles werden nicht exportiert.",
  "browser.select_element": "Element wählen",
  "browser.send_session": "An Session senden",
  "browser.shadow_dom": "Element liegt im Shadow DOM.",
  "browser.source": "Quelle:",
  "browser.start_test": "Test starten",
  "browser.tablet_size": "Tablet 820×1180",
  "browser.tap": "Tippen",
  "browser.test_case_json": "Testfall (JSON)",
  "browser.text_quote": "Text: „",
  "browser.type_focused": "Text in das fokussierte Feld tippen",
  "browser.type_text": "Text eintippen",
  "browser.what_change": "Was soll geändert werden?",
  "browser.window_size": "Fenstergröße",
} as const;

const en: Record<keyof typeof de, string> = {
  "browser.address": "Address",
  "browser.as_of": "As of ",
  "browser.attach_element_screenshot": "Attach element screenshot",
  "browser.back": "Back",
  "browser.browser_close": "Close browser",
  "browser.browser_closed":
    "The browser is closed. Enter an address and choose “Start browser”.",
  "browser.browser_host":
    "The browser runs on the session's host. For sessions on other machines it is not reachable in this version.",
  "browser.browser_own_window": "Browser to its own window",
  "browser.browser_unavailable": "Browser unavailable: ",
  "browser.browser_workspace": "Browser workspace",
  "browser.desktop_size": "Desktop 1280×800",
  "browser.focus_session_first":
    "Focus a session first — the browser belongs to its workspace.",
  "browser.forward": "Forward",
  "browser.frame_only": "Frame: only the frame element; its content is not read.",
  "browser.host_window_size": "Host browser window size — not a device simulator",
  "browser.image_loading": "Loading image …",
  "browser.into_composer": "Into the composer",
  "browser.narrow_size": "Narrow 390×844",
  "browser.no_errors": "No console/network errors.",
  "browser.no_runs": "No test runs yet.",
  "browser.no_shared_target":
    "No shared target: the workspace has no running service (manifest) and no browserOrigins are configured.",
  "browser.note_element": "Note about the element",
  "browser.offline_last": "Offline — last image with timestamp, input locked.",
  "browser.operate": "Operate",
  "browser.path_or_port": "/path or http://127.0.0.1:PORT/",
  "browser.preview": "Preview",
  "browser.reachable": "Reachable: ",
  "browser.registered_steps":
    "Registered steps (goto, click, fill, expectText, expectVisible, expectUrl) — no free code. The test runs in its own context, separate from your browser. A “/path” is relative to the first shared service.",
  "browser.reload": "Reload",
  "browser.screenshot": "Screenshot",
  "browser.scroll_down": "Scroll down",
  "browser.scroll_up": "Scroll up",
  "browser.secret_field": "Password/secret field: text and styles are not exported.",
  "browser.select_element": "Select element",
  "browser.send_session": "Send to session",
  "browser.shadow_dom": "The element is inside a shadow DOM.",
  "browser.source": "Source: ",
  "browser.start_test": "Start test",
  "browser.tablet_size": "Tablet 820×1180",
  "browser.tap": "Tap",
  "browser.test_case_json": "Test case (JSON)",
  "browser.text_quote": "Text: “",
  "browser.type_focused": "Type text into the focused field",
  "browser.type_text": "Type text",
  "browser.what_change": "What should be changed?",
  "browser.window_size": "Window size",
};

const catalogs = { de, en };

export type BrowserI18nKey = keyof typeof de;
export type BrowserI18nPattern = `browser.${string}`;

export function tBrowser(key: BrowserI18nKey, params?: I18nParams): string {
  return translate(catalogs, key, params);
}

export function tBrowserDynamic(key: BrowserI18nPattern, params?: I18nParams): string {
  return translate(catalogs, key, params);
}
