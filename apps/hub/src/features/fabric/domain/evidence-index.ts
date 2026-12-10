import type { EvidenceResult } from "@ancientvoid/contracts";

/**
 * EPIC-P96 T96.5: Evidence-Index für transitive Invalidierung nach PlanPatch.
 * Unbetroffene Factories/Tasks behalten gültige Evidence (Q08 / AC-P96-3).
 */

export interface FabricEvidenceRef {
  id: string;
  requirement: string;
  factoryId: string;
  taskId: string | null;
  result: EvidenceResult;
  /** Evidenz, die von dieser abhängt (z. B. Integration nach Unit). */
  dependsOn: readonly string[];
}

export interface InvalidateEvidenceResult {
  invalidatedIds: string[];
  /** Index nach Markierung als stale. */
  entries: FabricEvidenceRef[];
}

/** Transitiv stale setzen: betroffene Seeds + alle Nachfolger über dependsOn. */
export function invalidateEvidenceTransitive(
  entries: readonly FabricEvidenceRef[],
  seedIds: ReadonlySet<string>,
): InvalidateEvidenceResult {
  const byId = new Map(entries.map((e) => [e.id, { ...e, dependsOn: [...e.dependsOn] }]));
  const dependents = new Map<string, string[]>();
  for (const e of byId.values()) {
    for (const dep of e.dependsOn) {
      const list = dependents.get(dep) ?? [];
      list.push(e.id);
      dependents.set(dep, list);
    }
  }

  const invalidated = new Set<string>();
  const queue = [...seedIds].filter((id) => byId.has(id));
  while (queue.length > 0) {
    const id = queue.pop()!;
    if (invalidated.has(id)) continue;
    invalidated.add(id);
    for (const next of dependents.get(id) ?? []) {
      if (!invalidated.has(next)) queue.push(next);
    }
  }

  const next: FabricEvidenceRef[] = [];
  for (const e of byId.values()) {
    if (invalidated.has(e.id) && e.result !== "stale") {
      next.push({ ...e, result: "stale" });
    } else {
      next.push(e);
    }
  }
  return { invalidatedIds: [...invalidated].sort(), entries: next };
}

/**
 * Seeds aus betroffenen Factories/Tasks/Requirements — nur diese Zweige.
 * Evidence anderer Factories bleibt unberührt (Q08).
 */
export function evidenceSeedsForScope(
  entries: readonly FabricEvidenceRef[],
  scope: {
    factoryIds?: ReadonlySet<string>;
    taskIds?: ReadonlySet<string>;
    requirements?: ReadonlySet<string>;
  },
): Set<string> {
  const seeds = new Set<string>();
  for (const e of entries) {
    if (scope.factoryIds?.has(e.factoryId)) {
      seeds.add(e.id);
      continue;
    }
    if (e.taskId && scope.taskIds?.has(e.taskId)) {
      seeds.add(e.id);
      continue;
    }
    if (scope.requirements?.has(e.requirement) && scope.factoryIds?.has(e.factoryId)) {
      seeds.add(e.id);
    }
  }
  return seeds;
}
