/** P101 T101.12: Code-Suche in der Session ohne globale CustomEvents — je App-Instanz. */

export function createCodeSearchBus() {
  const listeners = new Set<() => void>();
  return {
    subscribe(fn: () => void): () => void {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    request(): void {
      for (const fn of listeners) fn();
    },
  };
}
export type CodeSearchBus = ReturnType<typeof createCodeSearchBus>;
