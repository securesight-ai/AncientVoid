/**
 * Sprite-Atlas: Kopie aus VoidWarden (`web/public/nyx/nyx-atlas.{png,json}`, Commit 46430cf vom 2026-11-06,
 * Werk des Projekteigners; Herkunft und Prüfsummen in docs/design-system.md). Ein Streifen aus 64×64-Bildern,
 * Zustände nacheinander in dieser Reihenfolge. Keine Laufzeitabhängigkeit zu VoidWarden.
 */
export const ATLAS: readonly { state: string; frames: number; ms: number }[] = [
  { state: "idle", frames: 7, ms: 130 },
  { state: "listening", frames: 5, ms: 110 },
  { state: "approval_pending", frames: 4, ms: 150 },
  { state: "executing", frames: 6, ms: 90 },
  { state: "success", frames: 3, ms: 120 },
  { state: "error", frames: 4, ms: 90 },
  { state: "offline", frames: 4, ms: 200 },
];

export type Companion = { id: string; name: string; image: string; timing: number[] };
export type Gallery = { active: string; items: Companion[] };
