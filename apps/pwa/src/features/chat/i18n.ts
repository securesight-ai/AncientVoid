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
  "chat.err_create": "Die Sitzung konnte nicht angelegt werden.",
  "chat.err_incomplete": "Die Antwort ist noch nicht vollständig geladen.",
  "chat.err_send": "Die Frage kam nicht an.",
  "chat.err_session": "Diese Sitzung gibt es hier nicht.",
  "chat.err_stop": "Unterbrechen hat nicht geklappt.",
  "chat.fu_deeper": "Erklär es genauer",
  "chat.fu_example": "Gib mir ein kleines Beispiel dazu",
  "chat.fu_explain_code": "Erklär mir den Code Schritt für Schritt",
  "chat.fu_next_step": "Was ist der nächste Schritt?",
  "chat.fu_shorter": "Kürzer, bitte",
  "chat.fu_summarize_sources": "Fasse die Quellen zusammen",
  "chat.headline": "Was möchten Sie wissen?",
  "chat.history": "Verlauf",
  "chat.history_soon": "Der Verlauf kommt mit der Hub-Anbindung.",
  "chat.input_placeholder": "Fragen Sie etwas …",
  "chat.loading": "Die Fläche wird geladen …",
  "chat.new_chat": "Neuer Chat",
  "chat.not_ready": "Antworten folgen, sobald die Hub-Anbindung fertig ist.",
  "chat.off": "Dieser Hub bietet keinen Chat an.",
  "chat.off_classic": "Zur bisherigen Oberfläche",
  "chat.pending": "wartet",
  "chat.send": "Senden",
  "chat.sources": "Quellen",
  "chat.status_approval": "Ich brauche kurz deine Freigabe.",
  "chat.status_done": "Fertig.",
  "chat.status_failed": "Etwas ist schiefgelaufen.",
  "chat.status_idle": "Bereit.",
  "chat.status_interrupted": "Der Lauf wurde unterbrochen.",
  "chat.status_paused": "Ich halte kurz an.",
  "chat.status_sending": "Deine Frage ist unterwegs …",
  "chat.status_thinking": "Ich denke nach …",
  "chat.status_working": "Ich prüfe etwas …",
  "chat.status_writing": "Ich schreibe eine Antwort …",
  "chat.stop": "Unterbrechen",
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
  "chat.thread": "Gespräch",
  "chat.why": "Warum diese Antwort?",
  "chat.why_adapter": "Adapter",
  "chat.why_answered_at": "Antwort von",
  "chat.why_approval": "Freigabe gebraucht",
  "chat.why_model": "Modell",
  "chat.why_project": "Arbeitsordner",
  "chat.why_session": "Sitzung",
  "chat.why_session_id": "Sitzungs-Id",
  "chat.why_sources": "Quellen in der Antwort",
  "chat.why_style": "Antwortlänge",
  "chat.why_turns": "Fragen bisher",
} as const;

const en: Record<keyof typeof de, string> = {
  "chat.brand": "AI HUB",
  "chat.brand_note": "with your AI hub",
  "chat.customize": "Customise",
  "chat.customize_soon": "Appearance applies to both interfaces.",
  "chat.err_create": "The session could not be created.",
  "chat.err_incomplete": "The answer is not fully loaded yet.",
  "chat.err_send": "The question did not arrive.",
  "chat.err_session": "This session does not exist here.",
  "chat.err_stop": "Interrupting did not work.",
  "chat.fu_deeper": "Explain it in more detail",
  "chat.fu_example": "Give me a small example",
  "chat.fu_explain_code": "Explain the code step by step",
  "chat.fu_next_step": "What is the next step?",
  "chat.fu_shorter": "Shorter, please",
  "chat.fu_summarize_sources": "Summarize the sources",
  "chat.headline": "What would you like to know?",
  "chat.history": "History",
  "chat.history_soon": "The history comes with the hub connection.",
  "chat.input_placeholder": "Ask something …",
  "chat.loading": "Loading the interface …",
  "chat.new_chat": "New chat",
  "chat.not_ready": "Answers follow once the hub connection is finished.",
  "chat.off": "This hub does not offer a chat.",
  "chat.off_classic": "To the previous interface",
  "chat.pending": "waiting",
  "chat.send": "Send",
  "chat.sources": "Sources",
  "chat.status_approval": "I need your approval for a moment.",
  "chat.status_done": "Done.",
  "chat.status_failed": "Something went wrong.",
  "chat.status_idle": "Ready.",
  "chat.status_interrupted": "The run was interrupted.",
  "chat.status_paused": "I am pausing briefly.",
  "chat.status_sending": "Your question is on its way …",
  "chat.status_thinking": "I am thinking …",
  "chat.status_working": "I am checking something …",
  "chat.status_writing": "I am writing an answer …",
  "chat.stop": "Interrupt",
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
  "chat.thread": "Conversation",
  "chat.why": "Why this answer?",
  "chat.why_adapter": "Adapter",
  "chat.why_answered_at": "Answer from",
  "chat.why_approval": "Approval needed",
  "chat.why_model": "Model",
  "chat.why_project": "Working folder",
  "chat.why_session": "Session",
  "chat.why_session_id": "Session id",
  "chat.why_sources": "Sources in the answer",
  "chat.why_style": "Answer length",
  "chat.why_turns": "Questions so far",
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
