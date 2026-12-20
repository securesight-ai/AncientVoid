import { MAX_EVENT_PAYLOAD_BYTES } from "@ancientvoid/contracts";

/**
 * T119.8: `details` ist Beigabe am tool_result — der Planstand der op-basierten
 * Werkzeuge. Sie darf das Ereignis nicht über K5 heben: sonst ersetzt der
 * EventStore die ganze Nutzlast durch einen Vorschau-Anker, und `edit` meldet
 * Diff und Patch in `details`, während der Text selbst kurz ist. Passt es nicht,
 * reist das Ergebnis ohne `details`; die Laufleiste bleibt beim vorigen
 * lesbaren Stand (EPIC-P119 §3.8).
 */
export function withDetails(payload: Record<string, unknown>, details: Record<string, unknown> | undefined): Record<string, unknown> {
  if (!details) return payload;
  const mitDetails = { ...payload, details };
  return JSON.stringify(mitDetails).length <= MAX_EVENT_PAYLOAD_BYTES ? mitDetails : payload;
}
