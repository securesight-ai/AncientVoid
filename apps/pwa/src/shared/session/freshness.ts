/**
 * K10: woher stammt eine Hub-Antwort? X-AncientVoid-Cached-At setzt der Service
 * Worker, wenn er offline die zuletzt gespeicherte Projektion ausliefert. Eine
 * erfolgreiche Antwort ohne den Marker ist live — auch dann, wenn vorher eine
 * gecachte kam (Netz kann an sein, während der Hub down war; das „online”-Event
 * des Browsers feuert in dem Fall nie). Die UI zeigt/leert ihre „Daten vom …"-
 * Meldung nach genau diesen Signalen.
 */

export type Freshness =
  | { kind: "stale"; cachedAt: string }
  | { kind: "fresh" };

const listeners = new Set<(next: Freshness) => void>();

/** P101 T101.12: Modul-lokal statt document-CustomEvent. */
export function subscribeFreshness(fn: (next: Freshness) => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function announceDataFreshness(res: Response): void {
  const cachedAt = res.headers.get("X-AncientVoid-Cached-At");
  const next: Freshness | null = cachedAt
    ? { kind: "stale", cachedAt }
    : res.ok
      ? { kind: "fresh" }
      : null;
  if (!next) return;
  for (const fn of listeners) fn(next);
}
