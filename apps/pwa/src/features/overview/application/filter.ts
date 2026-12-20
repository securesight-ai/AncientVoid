/** P101 T101.12: Übersichtsfilter ohne globale CustomEvents — je App-Instanz. */

export function createOverviewFilter() {
  const listeners = new Set<(filter: string) => void>();
  return {
    subscribe(fn: (filter: string) => void): () => void {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    request(filter: string): void {
      for (const fn of listeners) fn(filter);
    },
  };
}
export type OverviewFilterBus = ReturnType<typeof createOverviewFilter>;
