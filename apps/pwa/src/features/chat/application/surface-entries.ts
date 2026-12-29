import { splitFollowUpLine } from "../domain/followup-line.ts";
import { stripStyleMarker } from "../domain/prompt-marker.ts";
import type { ChatAnswer, ChatEntry } from "../domain/transcript.ts";

/**
 * Chat-Fassade — aus dem Ereignisstrom die Form der Fläche machen.
 *
 * Eine zu große Antwort liegt beim Hub als Volltext separat. Ist er geholt, wird er an die
 * Stelle der Vorschau gesetzt und die Vorschlagszeile davon abgetrennt; bis dahin bleibt die
 * Vorschau mit ihrem Verweis stehen. Rein, gut prüfbar, ohne Wissen über Netze.
 */
export function finishEntries(entries: readonly ChatEntry[], wholeOf: (seq: number) => string | undefined): ChatEntry[] {
  return entries.map((entry): ChatEntry => {
    if (entry.kind !== "answer" || entry.blobRef === null) return entry;
    const whole = wholeOf(entry.seq);
    if (whole === undefined) return entry;
    const written = splitFollowUpLine(stripStyleMarker(whole));
    const answer: ChatAnswer = { ...entry, text: written.text, suggestions: written.suggestions, blobRef: null };
    return answer;
  });
}
