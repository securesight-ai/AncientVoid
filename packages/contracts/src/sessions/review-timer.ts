/**
 * ADR-0193: Bietet der Agent nach einer Programmieraufgabe das Review an und reagiert niemand, schickt der Hub nach fünf
 * Minuten Ruhe den festen Review-Auftrag ab, höchstens einmal je Nachricht des Menschen.
 *
 * Die Antwort des Agenten entscheidet nur, OB der Knopf erscheint, nie WAS gesendet wird (PRD §8.5): Gesendet wird
 * ausschließlich `REVIEW_AUTO_TEXT`. Folgefragen, die der Agent selbst formuliert, bleiben Knöpfe ohne Timer.
 */
import { splitFollowUpLine } from "../chat/followup-line.ts";

export const REVIEW_TIMER_MS = 5 * 60_000;
export const SESSION_REVIEW_TIMER = "session.review_timer";
/** Wer den Auftrag schickt: zählt als Automatik (`actorKind`), nicht als Mensch. */
export const REVIEW_TIMER_ACTOR = "automation:review-timer";
export const reviewTimerCancelPath = (sessionId: string): string => `/api/sessions/${encodeURIComponent(sessionId)}/review-timer/cancel`;

export type ReviewLanguage = "de" | "en";
/** Der Vorschlag, den die Regel dem Agenten wörtlich vorgibt (ADR-0190 §5, ADR-0193). */
export const REVIEW_OFFER: Readonly<Record<ReviewLanguage, string>> = { de: "Prüf die Änderung noch einmal kritisch", en: "Review the change critically" };
/** Was der Hub nach Ablauf sendet. Der Zusatz sagt dem Agenten, dass kein Mensch geschrieben hat. */
export const REVIEW_AUTO_TEXT: Readonly<Record<ReviewLanguage, string>> = {
  de: "Prüf die Änderung noch einmal kritisch. (Automatisch abgeschickt: fünf Minuten lang hat niemand reagiert.)",
  en: "Review the change critically. (Sent automatically: nobody reacted for five minutes.)",
};

export type ReviewTimerEvent =
  | { state: "armed"; dueAt: string; language: ReviewLanguage }
  | { state: "cancelled"; reason: "human_input" | "human_cancel" | "turn_started" | "session_ended" }
  | { state: "fired"; ok: boolean };

const plain = (text: string): string => text.trim().replace(/^["„“'»«]+|["„“'»«.!?]+$/g, "").replace(/\s+/g, " ").toLowerCase();

/** Steht das Review-Angebot als erste Folgefrage am Ende der Antwort? Dann die Sprache, sonst null. */
export function reviewOffered(answer: string): ReviewLanguage | null {
  const first = splitFollowUpLine(answer).suggestions[0];
  if (first === undefined) return null;
  const seen = plain(first);
  if (seen === plain(REVIEW_OFFER.de)) return "de";
  if (seen === plain(REVIEW_OFFER.en)) return "en";
  return null;
}
