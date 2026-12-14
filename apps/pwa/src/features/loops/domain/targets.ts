import type { LoopTarget } from "@ancientvoid/contracts";

/**
 * ADR-0142: das Ziel eines Loops — getippt oder aus den Dokumenten des Projekts gewählt. Die Liste
 * kommt vom Loop (ralph-hub: Epics mit Aufgaben, Bugs, ADRs, PRD), gesucht wird in Kennung, Art und
 * Titel. Offene stehen vor erledigten. Lädt die Liste nicht, bleibt das Feld und der Grund steht daneben.
 */
export function filterTargets(targets: readonly LoopTarget[], query: string, kind: string, limit = 50): LoopTarget[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return targets
    .filter((t) => !kind || t.kind === kind)
    .filter((t) => words.every((w) => `${t.id} ${t.kind} ${t.label}`.toLowerCase().includes(w)))
    .sort((a, b) => Number(a.done ?? false) - Number(b.done ?? false))
    .slice(0, limit);
}
