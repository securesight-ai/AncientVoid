/** P101 T101.12: Layout-Wiederherstellung ohne globale CustomEvents — je App-Instanz. */

export type LayoutFractions = {
  kind: "1" | "2v" | "3v" | "2h" | "1+2" | "2x2";
  col: number;
  row: number;
  col2: number;
  window?: unknown;
};

export function createLayoutRestore() {
  const listeners = new Set<(layout: LayoutFractions) => void>();
  return {
    subscribe(fn: (layout: LayoutFractions) => void): () => void {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    request(layout: LayoutFractions): void {
      for (const fn of listeners) fn(layout);
    },
  };
}
export type LayoutRestoreBus = ReturnType<typeof createLayoutRestore>;
