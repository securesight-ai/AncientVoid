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

/** Unter dieser Länge steckt kein Inhalt in der Antwort — kein Grund für „Erklär es genauer". */
const KEIN_INHALT_CHARS = 40;

/** Begrüßung, Rückfrage oder Fehlerhinweis: eine Antwort, die nichts erklärt werden will. */
function ohneSubstanz(text: string): boolean {
  const body = text.trim();
  if (body.length < KEIN_INHALT_CHARS) return true;
  // Die Antwort fragt selbst zurück — „Erklär es genauer" ginge ins Leere.
  const letzte = body.split("\n").filter((zeile) => zeile.trim() !== "").at(-1) ?? "";
  return /[?]\s*$/.test(letzte);
}

/** „Erklär es genauer" direkt nochmal ist kein Fortschritt: der letzte Prompt war schon dieser. */
export function ohneWiederholung(ids: ChatFollowUpId[], letzterPrompt: string, erklaerPrompt: string): ChatFollowUpId[] {
  if (letzterPrompt.trim().toLocaleLowerCase() !== erklaerPrompt.trim().toLocaleLowerCase()) return ids;
  return ids.filter((id) => id !== "deeper");
}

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
    if (answer.text.length < SHORT_CHARS && !ohneSubstanz(answer.text)) ids.push("deeper");
  }
  if (ids.length === 0) {
    // Kein Inhalt in der Antwort: gar kein Knopf statt eines unpassenden (Punkt 7, Lösung 4).
    if (ohneSubstanz(answer.text)) return [];
    ids.push(question ? "next_step" : "deeper");
  }
  return [...new Set(ids)].slice(0, MAX_FOLLOW_UPS);
}
