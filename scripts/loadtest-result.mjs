/**
 * Urteil des K8-Lasttests (BUG-0430). Beides macht den Lauf rot, aber es sind zwei Befunde: Ein
 * verlorenes Ereignis fehlt im Strom, ein zu langsamer Hub hat es im Messfenster nicht angenommen.
 */
export function evaluateLoad(sessions, { expected, stored, appended }) {
  const lost = sessions.filter((s) => s.gaps > 0);
  const slow = sessions.filter((s) => s.persisted < expected);
  const missing = Math.max(0, appended - stored);
  const reasons = [];
  if (lost.length > 0) reasons.push(`events lost: seq gaps in ${lost.length} of ${sessions.length} sessions`);
  if (missing > 0) reasons.push(`events lost: hub counted ${appended} appended, only ${stored} stored`);
  if (slow.length > 0) {
    const least = Math.min(...slow.map((s) => s.persisted));
    reasons.push(`too slow: ${slow.length} of ${sessions.length} sessions below ${expected} events (least ${least})${lost.length === 0 && missing === 0 ? ", no event lost" : ""}`);
  }
  return { pass: reasons.length === 0, reasons };
}
