/**
 * Übersicht — die gewählte Reihenfolge (P0079).
 *
 * „geaendert“ (Standard): eine Liste, die zuletzt geänderte Sitzung oben. „stand“: die Gruppen nach Stand
 * (Braucht dich, Arbeitet, Angeheftet, Chat, Fertig, Ruhig) samt eigener Reihenfolge, darin nach Aktivität.
 * Rein, damit die Regel ohne Browser prüfbar ist.
 */
export type OverviewSortierung = "geaendert" | "stand";

export function isOverviewSortierung(value: unknown): value is OverviewSortierung {
  return value === "geaendert" || value === "stand";
}

/** Projektkarten: nach Stand erst die höchste Gruppe, sonst allein die letzte Aktivität — neueste zuerst. */
export function rankProjects<T>(items: readonly T[], sortierung: OverviewSortierung, rank: (item: T) => number, last: (item: T) => number): T[] {
  return [...items].sort((a, b) => (sortierung === "stand" ? rank(a) - rank(b) : 0) || last(b) - last(a));
}
