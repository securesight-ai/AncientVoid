import type { SessionEvent } from "./session-event.ts";

/** Systemzeile für eine Lücke, die kein resync mehr schließt (BUG-0404): der Verlauf geht
 *  weiter, aber mit Sprung — das steht dann im Chat statt nur in der seq-Buchführung. */
export function tailGapEvent(opts: {
  sessionId: string;
  /** erste fehlende seq */
  from: number;
  /** erste seq nach der Lücke */
  to: number;
  now?: string;
}): SessionEvent {
  const missing = opts.to - opts.from;
  const range = missing === 1 ? `#${opts.from}` : `#${opts.from} → #${opts.to - 1}`;
  return {
    seq: opts.from,
    ts: opts.now ?? new Date().toISOString(),
    sessionId: opts.sessionId,
    type: "system",
    summary: `Verlauf unvollständig: ${missing} ${missing === 1 ? "Ereignis fehlt" : "Ereignisse fehlen"} (${range})`,
    payload: { kind: "session.tail_gap", from: opts.from, to: opts.to - 1 },
    blobRef: null,
  };
}
