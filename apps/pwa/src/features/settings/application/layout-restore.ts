/** P101 T101.12: Layout-Wiederherstellung ohne globale CustomEvents. */

export type LayoutFractions = {
  kind: "1" | "2v" | "3v" | "2h" | "1+2" | "2x2";
  col: number;
  row: number;
  col2: number;
  window?: unknown;
};

const listeners = new Set<(layout: LayoutFractions) => void>();

export function subscribeRestoreLayout(fn: (layout: LayoutFractions) => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function requestRestoreLayout(layout: LayoutFractions): void {
  for (const fn of listeners) fn(layout);
}
