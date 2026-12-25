import { MAX_SUMMARY_CHARS } from "./event.ts";

/**
 * BUG-0467: Ein `assistant`-Ereignis ist ein Abschnitt, nicht immer eine Nachricht. Der
 * ACP-Adapter leert seinen Textpuffer alle 1,5 s in den Strom (BUG-0033, BUG-0293) — eine
 * Antwort kommt so in mehreren Ereignissen an, mitten im Wort geschnitten. Diese Regel fasst
 * die Abschnitte einer Nachricht zu einem Ereignis zusammen: `seq`, `ts` und die übrigen Felder
 * des ersten, `text` aller, `endSeq` der letzte. Hub und PWA lesen sie gleich.
 *
 * - Ein Abschnitt ist ein `assistant`-Ereignis mit Text und sonst nichts in den Nutzdaten,
 *   nicht ausgelagert (K5): was nur als Vorschau dasteht, lädt erst nach.
 * - Zusammengehörig sind Abschnitte, zwischen denen nichts liegt oder nur `acp.context` —
 *   die Kontextmeldung des Agenten kommt mitten im Text vor (gemessen an omp, 25.12.2026).
 * - Alles andere beendet die Nachricht: ein Prompt, Werkzeug, ein Fehler, eine Systemzeile —
 *   und das Denken: Auf eine Meldung mit neuem Denken folgt eine neue Meldung (ebenda).
 *
 * Gleiche Ereignisobjekte ergeben gleiche Nachrichtobjekte: Die Zeilen der PWA zeichnen nur
 * neu, wenn sich ihr Inhalt ändert (T18.6), und eine wachsende Nachricht ändert sich wirklich.
 */

/** Das Ende einer Nachricht aus mehreren Abschnitten: `seq` ihres letzten Abschnitts. */
export type AssistantMessage<T> = T & { endSeq?: number };

/** Was die Regel liest — Hub und PWA reichen ihre eigenen Ereignistypen durch. */
type Abschnitt = { seq: number; type: string; payload: Record<string, unknown>; blobRef: string | null };

/** Je letztem Abschnitt die gefügte Nachricht — gültig für genau diesen ersten Stand der Nachricht. */
const gefügt = new WeakMap<object, { erster: unknown; nachricht: unknown }>();

function fügeZusammen<T extends Abschnitt>(erster: AssistantMessage<T>, letzter: T): AssistantMessage<T> {
  const bekannt = gefügt.get(letzter);
  if (bekannt && bekannt.erster === erster) return bekannt.nachricht as AssistantMessage<T>;
  const text = `${erster.payload.text}${letzter.payload.text}`;
  const eineZeile = text.replace(/\s+/g, " ").trim();
  const nachricht: AssistantMessage<T> = {
    ...erster,
    summary: eineZeile.length > MAX_SUMMARY_CHARS ? `${eineZeile.slice(0, MAX_SUMMARY_CHARS - 1)}…` : eineZeile,
    payload: { text },
    endSeq: letzter.seq,
  };
  gefügt.set(letzter, { erster, nachricht });
  return nachricht;
}

/** Der Strom mit einer Nachricht als einem Ereignis; ohne etwas zu fügen, der Strom selbst. */
export function assistantMessages<T extends Abschnitt>(events: readonly T[]): AssistantMessage<T>[] {
  const out: AssistantMessage<T>[] = [];
  let offen: { at: number; nachricht: AssistantMessage<T> } | null = null;
  let gefügtWas = false;
  for (const event of events) {
    if (event.type === "assistant" && event.blobRef === null && typeof event.payload.text === "string" && Object.keys(event.payload).every((key) => key === "text")) {
      if (offen) {
        out[offen.at] = offen.nachricht = fügeZusammen(offen.nachricht, event);
        gefügtWas = true;
        continue;
      }
      out.push(event);
      offen = { at: out.length - 1, nachricht: event };
      continue;
    }
    out.push(event);
    // Nur die Kontextmeldung des Agenten liegt zwischen zwei Abschnitten, ohne die Nachricht zu beenden.
    if (event.type !== "system" || event.payload.kind !== "acp.context") offen = null;
  }
  return gefügtWas ? out : (events as AssistantMessage<T>[]);
}
