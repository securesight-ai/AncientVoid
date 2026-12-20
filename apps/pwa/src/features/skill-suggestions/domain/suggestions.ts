import type { SkillSuggestion } from "@ancientvoid/contracts";

/**
 * EPIC-P114 T114.9 (§3.5, PM114-7): Was dieses Gerät je Projekt an Vorschlägen gezeigt hat.
 * `ids` sind alle je gezeigten Karten, `day` der Tag, an dem die letzte neue Karte erschien.
 */
export interface ShownMemory {
  [project: string]: { day: string; ids: string[] };
}

/** Der Kalendertag des Geräts als YYYY-MM-DD. */
export function localDay(now: Date): string {
  return [now.getFullYear(), String(now.getMonth() + 1).padStart(2, "0"), String(now.getDate()).padStart(2, "0")].join("-");
}

/** Höchstens eine neue Karte je Projekt und Tag; eine schon gezeigte kommt nicht wieder. */
export function pickSuggestion(suggestions: readonly SkillSuggestion[], memory: ShownMemory, project: string, today: string): SkillSuggestion | null {
  const shown = memory[project];
  if (shown?.day === today) return null;
  return suggestions.find((suggestion) => !shown?.ids.includes(suggestion.id)) ?? null;
}

export function noteShown(memory: ShownMemory, project: string, id: string, today: string): ShownMemory {
  const shown = memory[project];
  return { ...memory, [project]: { day: today, ids: [...(shown?.ids ?? []), id] } };
}
