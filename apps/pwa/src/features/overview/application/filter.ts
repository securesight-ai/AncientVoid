/** P101 T101.12: Übersichtsfilter ohne globale CustomEvents. */

const listeners = new Set<(filter: string) => void>();

export function subscribeOverviewFilter(fn: (filter: string) => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function requestOverviewFilter(filter: string): void {
  for (const fn of listeners) fn(filter);
}
