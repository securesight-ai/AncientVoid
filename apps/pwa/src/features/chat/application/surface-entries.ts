import { splitFollowUpLine } from "../domain/followup-line.ts";
import { followUpsOf, type ChatFollowUpId } from "../domain/followups.ts";
import { stripStyleMarker } from "../domain/prompt-marker.ts";
import { sourcesOf, type ChatSource } from "../domain/sources.ts";
import { lastAnswerOf, type ChatAnswer, type ChatEntry } from "../domain/transcript.ts";

/**
 * Chat-Fassade — aus dem Ereignisstrom die Form der Fläche machen.
 *
 * Eine zu große Frage oder Antwort liegt beim Hub als Volltext separat. Ist er geholt, wird er an
 * die Stelle der Vorschau gesetzt und die Vorschlagszeile davon abgetrennt; bis dahin bleibt die
 * Vorschau mit ihrem Verweis stehen. Rein, gut prüfbar, ohne Wissen über Netze.
 */
export function finishEntries(entries: readonly ChatEntry[], wholeOf: (seq: number) => string | undefined): ChatEntry[] {
  return entries.map((entry): ChatEntry => {
    const whole = entry.blobRef ? wholeOf(entry.seq) : undefined;
    if (whole === undefined) return entry;
    if (entry.kind === "question") return { ...entry, text: stripStyleMarker(whole), blobRef: null };
    const written = splitFollowUpLine(stripStyleMarker(whole));
    const answer: ChatAnswer = { ...entry, text: written.text, suggestions: written.suggestions, blobRef: null };
    return answer;
  });
}

/** Was eine Sitzung an Antworten enthält — die Fläche rechnet daraus Pills und Vorschläge. */
export interface ChatReadyAnswer {
  answer: ChatAnswer;
  sources: ChatSource[];
  followUps: ChatFollowUpId[];
}

/** Die letzte Antwort mit der Frage davor. */
export function readyAnswerOf(entries: readonly ChatEntry[]): ChatReadyAnswer | null {
  const answer = lastAnswerOf(entries);
  if (answer === null) return null;
  const before = entries.slice(0, entries.indexOf(answer)).reverse();
  const question = before.find((entry) => entry.kind === "question") ?? null;
  const sources = sourcesOf(answer.text);
  return { answer, sources, followUps: followUpsOf(answer, question, sources.length) };
}
