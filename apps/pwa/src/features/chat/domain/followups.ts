import type { ChatAnswer, ChatQuestion } from "./transcript.ts";

/**
 * Chat-Fassade WP3 — Folgefragen.
 *
 * Das sind **keine** Gedanken des Modells über sich selbst, sondern nachvollziehbare
 * Schnellaktionen: Sie hängen daran, wie die Antwort gebaut ist (Code, Links, Länge). Ein Klick
 * sendet einen echten Prompt an dieselbe Sitzung. Welche Wörter dazugehören, steht im
 * i18n-Katalog (`chat.fu_*`), nicht hier.
 */
export type ChatFollowUpId = "explain_code" | "example" | "summarize_sources" | "shorter" | "deeper" | "next_step";

/** Höchstens drei Vorschläge — eine Liste, die man überfliegen kann. */
export const MAX_FOLLOW_UPS = 3;

const hasCode = (text: string): boolean => text.includes("```") || /^\s{4,}\S/m.test(text);

/** Eine Antwort „lang“ oder „kurz“? Grobe Zeichenzahlen, keine Token-Rechnerei. */
const LONG_CHARS = 1400;
const SHORT_CHARS = 320;

/**
 * Die Vorschläge zu einer fertigen Antwort, in dieser Reihenfolge. Ohne Antwort (oder während
 * sie noch läuft) gibt es keine — sonst würde man in eine laufende Antwort fragen.
 */
export function followUpsOf(answer: ChatAnswer | null, question: ChatQuestion | null, sourceCount = 0): ChatFollowUpId[] {
  if (!answer) return [];
  const ids: ChatFollowUpId[] = [];
  if (hasCode(answer.text)) ids.push("explain_code", "example");
  if (sourceCount > 0) ids.push("summarize_sources");
  // Die Längen-Regeln nur ohne Code: zu einer CODE-Antwort paart sich „Erklär den Code“,
  // nicht „Kürzer“ — der Code ist gerade der Grund für die Länge.
  if (!hasCode(answer.text)) {
    if (answer.text.length > LONG_CHARS) ids.push("shorter");
    if (answer.text.length < SHORT_CHARS) ids.push("deeper");
  }
  if (ids.length === 0) ids.push(question ? "next_step" : "deeper");
  return [...new Set(ids)].slice(0, MAX_FOLLOW_UPS);
}
