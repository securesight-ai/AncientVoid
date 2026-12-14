/**
 * ADR-0085: die gespeicherte Reihe bestimmt die Reihenfolge. Liefert ein aelterer Hub
 * keine Positionen, bleibt die Reihenfolge erhalten, die der Hub gesendet hat —
 * sonst rechnet `undefined - undefined` = NaN und die Liste wuerde willkuellr stehen.
 */
export function queueOrder<T extends { position?: number }>(items: T[]): T[] {
  if (!items.every((q) => typeof q.position === "number")) return [...items];
  return [...items].sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
}

/**
 * BUG-0280: Eine vorgemerkte eigene Eingabe soll im Chat als eigene Zeile mit
 * Status sichtbar sein — der Streifen unten bleibt die Verwaltung, ist aber
 * nicht der einzige Nachweis. Volle Texte; die Reihe führt der Hub (ADR-0085).
 */
export type PendingOwnRow = { id: string; text: string; status: "waiting" | "unknown" };

export function pendingOwnRows(items: { id: string; text: string; delivery?: string; position?: number }[]): PendingOwnRow[] {
  return queueOrder(items).map((q) => ({ id: q.id, text: q.text, status: q.delivery === "unknown" ? "unknown" : "waiting" }));
}
