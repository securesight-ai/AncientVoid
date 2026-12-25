import type { AppEntry } from "./types.ts";

/** Tauscht einen Eintrag mit seinem Nachbarn; am Rand bleibt die Liste, wie sie ist. */
export function moveEntry<T>(entries: readonly T[], index: number, by: -1 | 1): T[] {
  const other = index + by;
  if (index < 0 || index >= entries.length || other < 0 || other >= entries.length) return [...entries];
  const moved = [...entries];
  [moved[index], moved[other]] = [moved[other]!, moved[index]!];
  return moved;
}

/** Ersetzt den Eintrag mit gleicher Kennung oder hängt ihn an; die Reihenfolge der übrigen bleibt. */
export function upsertEntry(entries: readonly AppEntry[], entry: AppEntry): AppEntry[] {
  return entries.some((candidate) => candidate.id === entry.id)
    ? entries.map((candidate) => (candidate.id === entry.id ? entry : candidate))
    : [...entries, entry];
}

/** Gleiches Ziel: gleiche Variante und gleiche Adresse oder gleicher Vault mit Datei. */
export function sameTarget(a: AppEntry, b: AppEntry): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === "obsidian") return b.kind === "obsidian" && a.vault === b.vault && a.root === b.root;
  if (a.kind === "desktop") return b.kind === "desktop" && a.desktopId === b.desktopId;
  return b.kind !== "obsidian" && b.kind !== "desktop" && a.url === b.url;
}
