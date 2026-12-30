import type { ChatEvent } from "../domain/transcript.ts";

/**
 * Chat-Fassade — die Volltexte ausgelagerter Fragen und Antworten (K5).
 *
 * Von langen Nachrichten schickt der Hub nur den Anfang; der Volltext liegt im Auslagerungs-
 * speicher. Diese Datei weiß, welche Volltexte schon da sind, welche nicht zu holen waren,
 * und wann sich eine weitere Anfrage überhaupt lohnt. Geltungsbereich ist immer eine
 * Unterhaltung: `clear()` beim Wechsel, sonst schneiden Ereignisnummern aus einer
 * Unterhaltung die nächste ab. Rein — kein Dom, keine Hooks, gut prüfbar.
 */
export interface OffloadedTexts {
  /** Der bereits geholte Volltext zu diesem Ereignis, sonst nichts. */
  text(seq: number): string | undefined;
  remember(seq: number, whole: string): void;
  /** War diese Antwort schon nicht zu holen? */
  failed(seq: number): boolean;
  markFailed(seq: number): void;
  /** Welche ausgelagerten Antworten dürfen jetzt geholt werden? */
  loadable(events: Iterable<ChatEvent>): ChatEvent[];
  /** Lohnt eine Anfrage? Ohne diese Grenze drehte die Fläche zwischen Nachladen und Neubau. */
  worthFetching(events: Iterable<ChatEvent>): boolean;
  /** Für eine neue Unterhaltung: Volltexte und Fehlversuche dieser Unterhaltung vergessen. */
  clear(): void;
}

export const offloadedOf = (event: ChatEvent): string => ((event.type === "assistant" || event.type === "user") && event.blobRef !== null ? String(event.blobRef).replace(/^sha256:/, "") : "");

export function createOffloadedTexts(): OffloadedTexts {
  const texts = new Map<number, string>();
  const failed = new Set<number>();
  const loadable = (events: Iterable<ChatEvent>): ChatEvent[] =>
    [...events].filter((event) => {
      const hash = offloadedOf(event);
      return hash !== "" && !texts.has(event.seq) && !failed.has(event.seq);
    });
  return {
    text: (seq) => texts.get(seq),
    remember: (seq, whole) => void texts.set(seq, whole),
    failed: (seq) => failed.has(seq),
    markFailed: (seq) => void failed.add(seq),
    loadable,
    worthFetching: (events) => loadable(events).length > 0,
    clear: () => {
      texts.clear();
      failed.clear();
    },
  };
}
