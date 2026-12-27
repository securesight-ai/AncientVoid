/** Geräte-lokaler Filter (localStorage) — Domäne in `domain/event-filter.ts`. */
import { levelOf, presetOfStored } from "../domain/chat-level.ts";
import type { FilterPreset } from "../domain/event-filter.ts";

const KEY = "ancientvoid.filter";

/** Filter state is device-local (PRD §6.4, AC-P1-4) — never a server
 * roundtrip, survives reload via localStorage, and is per-device by
 * construction (each browser has its own storage). */
export function loadChatPreset(): FilterPreset {
  return presetOfStored(localStorage.getItem(KEY));
}

export function saveChatPreset(preset: FilterPreset): void {
  localStorage.setItem(KEY, preset);
}

/** Für den Start-Reiter neuer Kacheln (`app/tile-ref.ts`): beide Chat-Stufen sind dort „lesen“. */
export function loadFilter(): FilterPreset {
  const preset = loadChatPreset();
  return levelOf(preset) === "all" ? preset : "lesen";
}
