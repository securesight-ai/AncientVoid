import type { FactoryContract, TaskSpec } from "@ancientvoid/contracts";

/**
 * EPIC-P96 T96.4: deterministische DAG-Hilfen (Ready-Queue, Zyklenerkennung).
 * Kein LLM — nur Abhängigkeitsauflösung.
 */

export type IdPredicate = (id: string) => boolean;

/** Tasks, deren Abhängigkeiten erfüllt sind und die noch auf Start warten. */
export function resolveReadyTaskIds(
  tasks: readonly TaskSpec[],
  isSucceeded: IdPredicate,
  eligible: ReadonlySet<string>,
): string[] {
  const ready: string[] = [];
  for (const task of tasks) {
    if (!eligible.has(task.id)) continue;
    const deps = task.dependsOn ?? [];
    if (deps.every((d) => isSucceeded(d))) ready.push(task.id);
  }
  return ready.sort();
}

/** Factory ist bereit, wenn alle Factory-Dependencies delivered/accepted sind. */
export function resolveReadyFactoryIds(
  factories: readonly FactoryContract[],
  isDone: IdPredicate,
  eligible: ReadonlySet<string>,
): string[] {
  const ready: string[] = [];
  for (const f of factories) {
    if (!eligible.has(f.id)) continue;
    const deps = f.dependencies ?? [];
    if (deps.every((d) => isDone(d))) ready.push(f.id);
  }
  return ready.sort();
}

/** True, wenn die Abhängigkeitskanten einen Zyklus enthalten. */
export function hasCycle(nodes: ReadonlyMap<string, readonly string[]>): boolean {
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const dfs = (id: string): boolean => {
    if (visiting.has(id)) return true;
    if (visited.has(id)) return false;
    visiting.add(id);
    for (const next of nodes.get(id) ?? []) {
      if (dfs(next)) return true;
    }
    visiting.delete(id);
    visited.add(id);
    return false;
  };
  for (const id of nodes.keys()) {
    if (dfs(id)) return true;
  }
  return false;
}

/** Baut Task-Abhängigkeitsgraph (Kante: task → dependsOn). */
export function taskDependencyGraph(tasks: readonly TaskSpec[]): Map<string, readonly string[]> {
  const g = new Map<string, readonly string[]>();
  for (const t of tasks) g.set(t.id, [...(t.dependsOn ?? [])]);
  return g;
}

/** Baut Factory-Abhängigkeitsgraph. */
export function factoryDependencyGraph(
  factories: readonly FactoryContract[],
): Map<string, readonly string[]> {
  const g = new Map<string, readonly string[]>();
  for (const f of factories) g.set(f.id, [...(f.dependencies ?? [])]);
  return g;
}
