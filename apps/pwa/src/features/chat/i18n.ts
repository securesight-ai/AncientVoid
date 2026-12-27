/**
 * Feature-Texte Chat — generiert (EPIC-P112 T112.60 / R6, T112.104).
 * Quelle: scripts/i18n-catalog/features.json — nicht von Hand pflegen.
 * tChat(key): Schlüssel geprüft vom Compiler. tChatDynamic(key): zur Laufzeit gebildete
 * Schlüssel, nur im Namensraum des Eigentümers. Gemeinsame Texte (common) bleiben bei shared `t`.
 */
// shared `t` gereicht: eine Importzeile für eigene und gemeinsame Texte.
import { translate, t, type I18nParams } from "../../shared/i18n/index.ts";
export { t };

const de = {
  "chat.brand": "KI-HUB",
  "chat.brand_note": "mit Ihrem KI-Hub",
  "chat.customize": "Anpassen",
  "chat.customize_soon": "Das Aussehen gilt für beide Oberflächen.",
  "chat.headline": "Was möchten Sie wissen?",
  "chat.history": "Verlauf",
  "chat.history_soon": "Der Verlauf kommt mit der Hub-Anbindung.",
  "chat.input_placeholder": "Fragen Sie etwas …",
  "chat.loading": "Die Fläche wird geladen …",
  "chat.not_ready": "Antworten folgen, sobald die Hub-Anbindung fertig ist.",
  "chat.off": "Dieser Hub bietet keinen Chat an.",
  "chat.off_classic": "Zur bisherigen Oberfläche",
  "chat.send": "Senden",
  "chat.style_ausfuehrlich": "Ausführlich",
  "chat.style_kurz": "Kurz",
  "chat.style_label": "Antwortlänge",
  "chat.style_standard": "Standard",
  "chat.subline":
    "Schreiben Sie in gewöhnlichen Worten. Der Hub arbeitet im Hintergrund; Sie sehen Frage, Status und Antwort.",
  "chat.suggest_explain": "Erklären Sie mir etwas einfach",
  "chat.suggest_plan": "Planen Sie mit mir den nächsten Schritt",
  "chat.suggest_summarize": "Fassen Sie einen Text in fünf Punkten zusammen",
  "chat.surface": "Oberfläche",
  "chat.surface_chat": "Chat",
  "chat.surface_classic": "AncientVoid — bisherige Oberfläche öffnen",
  "chat.surface_classic_short": "AncientVoid",
} as const;

const en: Record<keyof typeof de, string> = {
  "chat.brand": "AI HUB",
  "chat.brand_note": "with your AI hub",
  "chat.customize": "Customise",
  "chat.customize_soon": "Appearance applies to both interfaces.",
  "chat.headline": "What would you like to know?",
  "chat.history": "History",
  "chat.history_soon": "The history comes with the hub connection.",
  "chat.input_placeholder": "Ask something …",
  "chat.loading": "Loading the interface …",
  "chat.not_ready": "Answers follow once the hub connection is finished.",
  "chat.off": "This hub does not offer a chat.",
  "chat.off_classic": "To the previous interface",
  "chat.send": "Send",
  "chat.style_ausfuehrlich": "Detailed",
  "chat.style_kurz": "Short",
  "chat.style_label": "Answer length",
  "chat.style_standard": "Standard",
  "chat.subline":
    "Write in ordinary words. The hub works in the background; you see the question, the status and the answer.",
  "chat.suggest_explain": "Explain something to me simply",
  "chat.suggest_plan": "Plan the next step with me",
  "chat.suggest_summarize": "Sum up a text in five points",
  "chat.surface": "Interface",
  "chat.surface_chat": "Chat",
  "chat.surface_classic": "AncientVoid — open the previous interface",
  "chat.surface_classic_short": "AncientVoid",
};

const catalogs = { de, en };

export type ChatI18nKey = keyof typeof de;
export type ChatI18nPattern = `chat.${string}`;

export function tChat(key: ChatI18nKey, params?: I18nParams): string {
  return translate(catalogs, key, params);
}

export function tChatDynamic(key: ChatI18nPattern, params?: I18nParams): string {
  return translate(catalogs, key, params);
}
