import { useState } from "preact/hooks";
import type { FilterPreset } from "../domain/event-filter.ts";
import { levelOf, presetOf, type ChatLevel } from "../domain/chat-level.ts";
import { useSessionFrame } from "./frame-context.ts";

/**
 * Wie viel der Chat zeigt — ein Wert je Ansicht, vom Gerät gelesen und bei einer Wahl dorthin
 * geschrieben. `showPreset` gilt nur für diese Ansicht: eine Fundstelle, die in der gewählten
 * Stufe verborgen läge, macht sie sichtbar, ohne die Wahl des Nutzers zu ändern.
 */
export function useChatLevel() {
  const { device } = useSessionFrame();
  const [filter, showPreset] = useState<FilterPreset>(() => device.loadChatPreset());
  const setFilter = (preset: FilterPreset) => {
    // BUG-0146: erst speichern — sobald die Wahl zu sehen ist, übersteht sie ein Neuladen.
    device.saveChatPreset(preset);
    showPreset(preset);
  };
  return { filter, setFilter, showPreset, chatLevel: levelOf(filter), setChatLevel: (level: ChatLevel) => setFilter(presetOf(level)) };
}
