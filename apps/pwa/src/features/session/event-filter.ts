/** Geräte-lokaler Filter (localStorage) — Domäne in `domain/event-filter.ts`. */
export {
  FILTERS,
  isEmptyThinking,
  showInChat,
  toolIdOf,
  type FilterPreset,
} from "./domain/event-filter.ts";
import type { FilterPreset } from "./domain/event-filter.ts";

/** Filter state is device-local (PRD §6.4, AC-P1-4) — never a server
 * roundtrip, survives reload via localStorage, and is per-device by
 * construction (each browser has its own storage). */
export function loadFilter(): FilterPreset {
  const stored = localStorage.getItem("ancientvoid.filter");
  return stored === "lesen" || stored === "ueberwachen" || stored === "debuggen" ? stored : "ueberwachen";
}
