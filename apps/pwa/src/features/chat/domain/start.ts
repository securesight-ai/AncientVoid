/**
 * Chat-Fassade WP2 — der leere Start.
 *
 * Drei Vorschläge, weil eine leere Fläche ohne Angebot nicht erklärbar ist. Es sind keine
 * Modell-Erfindungen: es sind drei feste Sätze, die der Mensch antippen kann, und jeder
 * davon füllt nur die Eingabe.
 */
export const START_SUGGESTION_KEYS = ["chat.suggest_plan", "chat.suggest_summarize", "chat.suggest_explain"] as const;

/** Antwortstil — einfache deutsche Wörter, kein Fachausdruck. */
export type ChatStyle = "kurz" | "standard" | "ausfuehrlich";
export const CHAT_STYLES: readonly ChatStyle[] = ["kurz", "standard", "ausfuehrlich"];
export const DEFAULT_CHAT_STYLE: ChatStyle = "standard";

/** Der Text zu einem Stil (feste Katalog-Schlüssel, keine zur Laufzeit gebauten). */
export const CHAT_STYLE_KEYS: Record<ChatStyle, "chat.style_kurz" | "chat.style_standard" | "chat.style_ausfuehrlich"> = {
  kurz: "chat.style_kurz",
  standard: "chat.style_standard",
  ausfuehrlich: "chat.style_ausfuehrlich",
};

export function isChatStyle(value: unknown): value is ChatStyle {
  return typeof value === "string" && (CHAT_STYLES as readonly string[]).includes(value);
}
