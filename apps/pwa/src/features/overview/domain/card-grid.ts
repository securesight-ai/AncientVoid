/** EPIC-P128 T128.3: Ordnung und Pfeiltasten des Kartenrasters im Sessions-Modal — reine Regeln ohne DOM. */

/**
 * Reihenfolge, solange das Modal offen ist: wer schon gezeigt wurde, behält seinen Platz, Neues kommt hinten an.
 * So wandert keine Karte unter dem Zeiger oder dem Fokus weg (PM128-2), auch wenn sich ihr Zustand ändert.
 * `alive` sind alle Karten, die zum Suchtext passen; `wanted` ist die frische Sortierung der gewählten Gruppe.
 */
export function stableOrder(shown: readonly string[], wanted: readonly string[], alive: ReadonlySet<string>): string[] {
  const kept = shown.filter((key) => alive.has(key));
  const known = new Set(kept);
  return [...kept, ...wanted.filter((key) => !known.has(key))];
}

export interface CardBox {
  left: number;
  top: number;
}

/** Kanten derselben Reihe dürfen um Bruchteile abweichen (Zoom, Rundung). */
const SAME_ROW_PX = 2;

/**
 * Ziel einer Pfeiltaste im Raster: links/rechts der Reihe nach, hoch/runter in die Nachbarreihe zur nächsten Spalte.
 * Kein Ziel in dieser Richtung oder eine andere Taste → `null`.
 */
export function cardTarget(boxes: readonly CardBox[], at: number, key: string): number | null {
  const from = boxes[at];
  if (!from) return null;
  if (key === "Home") return 0;
  if (key === "End") return boxes.length - 1;
  if (key === "ArrowRight") return at + 1 < boxes.length ? at + 1 : null;
  if (key === "ArrowLeft") return at > 0 ? at - 1 : null;
  if (key !== "ArrowDown" && key !== "ArrowUp") return null;
  const down = key === "ArrowDown";
  const beyond = boxes.map((box, index) => ({ box, index })).filter(({ box }) => (down ? box.top > from.top + SAME_ROW_PX : box.top < from.top - SAME_ROW_PX));
  if (beyond.length === 0) return null;
  const tops = beyond.map(({ box }) => box.top);
  const row = down ? Math.min(...tops) : Math.max(...tops);
  const inRow = beyond.filter(({ box }) => Math.abs(box.top - row) <= SAME_ROW_PX);
  return inRow.reduce((best, next) => (Math.abs(next.box.left - from.left) < Math.abs(best.box.left - from.left) ? next : best)).index;
}
