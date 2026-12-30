import { useState } from "preact/hooks";
import { isOverviewSortierung, type OverviewSortierung } from "../domain/sortierung.ts";
import type { OverviewPrefs } from "./ports.ts";

/** Die Reihenfolge der Übersicht, am Gerät gemerkt; ohne Wahl „Zuletzt geändert“ (P0079). */
export function useOverviewSort(prefs: OverviewPrefs) {
  const [sortierung, setState] = useState<OverviewSortierung>(() => {
    const gespeichert = prefs.sortierung?.();
    return isOverviewSortierung(gespeichert) ? gespeichert : "geaendert";
  });
  const setSortierung = (wahl: OverviewSortierung): void => {
    prefs.setSortierung?.(wahl);
    setState(wahl);
  };
  return { sortierung, setSortierung };
}
