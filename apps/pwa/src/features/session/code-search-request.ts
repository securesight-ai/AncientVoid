/** P101 T101.12: Code-Suche in der Session ohne globale CustomEvents. */

const listeners = new Set<() => void>();

export function subscribeCodeSearch(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function requestCodeSearch(): void {
  for (const fn of listeners) fn();
}
