import { isPlanTool, MAX_EVENT_PAYLOAD_BYTES } from "@ancientvoid/contracts";

/**
 * T119.8: `details` ist Beigabe am tool_result — der Planstand der op-basierten
 * Werkzeuge. Sie darf das Ereignis nicht über K5 heben: sonst ersetzt der
 * EventStore die ganze Nutzlast durch einen Vorschau-Anker, und `edit` meldet
 * Diff und Patch in `details`, während der Text selbst kurz ist. Passt es nicht,
 * reist das Ergebnis ohne `details`. Ein Plan-Werkzeug behält sie immer: der Hub
 * liest den Plan, bevor der EventStore auslagert (ADR-0174).
 */
export function withDetails(payload: Record<string, unknown>, details: Record<string, unknown> | undefined, tool?: unknown): Record<string, unknown> {
  if (!details) return payload;
  if (isPlanTool(tool)) return { ...payload, details };
  const mitDetails = { ...payload, details };
  return JSON.stringify(mitDetails).length <= MAX_EVENT_PAYLOAD_BYTES ? mitDetails : payload;
}
