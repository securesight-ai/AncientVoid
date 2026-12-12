/**
 * EPIC-P96 T96.8 / P112 T112.54: kombinierter Integrations-Kandidat.
 */
import {
  FABRIC_SCHEMA_VERSION,
  IntegrationCandidate,
  IntegrationConstituent,
  type FabricOwnership,
  type IntegrationCandidate as IntegrationCandidateT,
} from "@ancientvoid/contracts";
import { pathCoveredBy } from "../domain/ownership.ts";

export interface ConstituentOffer {
  taskId: string;
  factoryId: string;
  candidateSha: string;
  ownership: FabricOwnership;
}

export type BuildCandidateResult =
  | { ok: true; candidate: IntegrationCandidateT }
  | { ok: false; reason: "empty" | "ownership_conflict" | "duplicate_task"; detail: string };

export function slugId(prefix: string, raw: string): string {
  const body = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  const core = /^[a-z]/.test(body) ? body : `x${body ? `-${body}` : ""}`;
  return `${prefix}-${core}`.slice(0, 64).replace(/-+$/g, "") || `${prefix}-x`;
}

/** Zwei Write-Globs überlappen sich (inkl. gemeinsamer Ressourcen). */
export function ownershipConflicts(a: FabricOwnership, b: FabricOwnership): boolean {
  for (const ra of a.resources) {
    if (b.resources.includes(ra)) return true;
  }
  for (const wa of a.write) {
    for (const wb of b.write) {
      if (wa === wb) return true;
      if (pathCoveredBy(wa, [wb]) || pathCoveredBy(wb, [wa])) return true;
    }
  }
  return false;
}

/**
 * Baut einen kombinierten Kandidaten. Überlappende Ownership → Konflikt
 * (serialisieren statt blind mergen). `combinedSha` kommt vom Git-/Broker-Port.
 */
export function buildCombinedCandidate(input: {
  projectId: string;
  baseSha: string;
  combinedSha: string;
  planRevision: number;
  constituents: readonly ConstituentOffer[];
  at: string;
  id?: string;
}): BuildCandidateResult {
  if (input.constituents.length === 0) {
    return { ok: false, reason: "empty", detail: "Keine Constituents für Integration" };
  }
  const seenTasks = new Set<string>();
  for (let i = 0; i < input.constituents.length; i++) {
    const a = input.constituents[i]!;
    if (seenTasks.has(a.taskId)) {
      return { ok: false, reason: "duplicate_task", detail: `Task ${a.taskId} doppelt` };
    }
    seenTasks.add(a.taskId);
    for (let j = i + 1; j < input.constituents.length; j++) {
      const b = input.constituents[j]!;
      if (ownershipConflicts(a.ownership, b.ownership)) {
        return {
          ok: false,
          reason: "ownership_conflict",
          detail: `Ownership-Konflikt ${a.taskId} ↔ ${b.taskId}`,
        };
      }
    }
  }

  const constituents = input.constituents.map((c) =>
    IntegrationConstituent.parse({
      schemaVersion: FABRIC_SCHEMA_VERSION,
      taskId: c.taskId,
      factoryId: c.factoryId,
      candidateSha: c.candidateSha,
    }),
  );

  const candidate = IntegrationCandidate.parse({
    schemaVersion: FABRIC_SCHEMA_VERSION,
    id: input.id ?? slugId("cand", `${input.projectId}-${input.combinedSha.slice(0, 8)}`),
    projectId: input.projectId,
    baseSha: input.baseSha,
    combinedSha: input.combinedSha,
    constituents,
    planRevision: input.planRevision,
    builtAt: input.at,
  });
  return { ok: true, candidate };
}
