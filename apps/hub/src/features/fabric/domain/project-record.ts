import {
  type FabricFactoryStatus,
  type FabricLease as FabricLeaseT,
  type FabricOutboxEntry as FabricOutboxEntryT,
  type FabricProjectPhase,
  type FabricTaskStatus,
  type FactoryContract,
  type ProjectSpec,
  type TaskSpec,
} from "@ancientvoid/contracts";
import {
  factoryDependencyGraph,
  hasCycle,
  taskDependencyGraph,
} from "./dag.ts";

/**
 * EPIC-P96 T96.4 / ADR-0143: Projekt-Datensatz (Form + Anlage).
 * Laufzeit-Mutationen liegen in `project-runtime.ts`.
 */

export interface FabricFactoryNode {
  contract: FactoryContract;
  status: FabricFactoryStatus;
}

export interface FabricTaskNode {
  spec: TaskSpec;
  status: FabricTaskStatus;
  leaseId: string | null;
  lastFencingToken: number | null;
}

export interface FabricProjectRecord {
  schemaVersion: 1;
  project: ProjectSpec;
  phase: FabricProjectPhase;
  planRevision: number;
  factories: FabricFactoryNode[];
  tasks: FabricTaskNode[];
  leases: FabricLeaseT[];
  outbox: FabricOutboxEntryT[];
  /** Nächster Fencing-Token (monoton, projektweit). */
  nextFencingToken: number;
  /** T96.11: Soft-Stop — Reconciler pausiert; Cancel bleibt hart. */
  pausedAt: string | null;
  cancelledAt: string | null;
  updatedAt: string;
}

/** Neues Projekt aus Spec + Factories + Tasks (Planrevision fest). */
export function createFabricProjectRecord(input: {
  project: ProjectSpec;
  factories: readonly FactoryContract[];
  tasks: readonly TaskSpec[];
  planRevision: number;
  at: string;
  phase?: FabricProjectPhase;
}): FabricProjectRecord {
  const taskGraph = taskDependencyGraph(input.tasks);
  const factoryGraph = factoryDependencyGraph(input.factories);
  if (hasCycle(taskGraph)) throw new Error("Task-DAG enthält einen Zyklus");
  if (hasCycle(factoryGraph)) throw new Error("Factory-DAG enthält einen Zyklus");
  for (const f of input.factories) {
    if (f.projectId !== input.project.id) {
      throw new Error(`Factory ${f.id} gehört nicht zu Projekt ${input.project.id}`);
    }
  }
  for (const t of input.tasks) {
    if (t.projectId !== input.project.id) {
      throw new Error(`Task ${t.id} gehört nicht zu Projekt ${input.project.id}`);
    }
    if (!input.factories.some((f) => f.id === t.factoryId)) {
      throw new Error(`Task ${t.id}: unbekannte Factory ${t.factoryId}`);
    }
  }
  return {
    schemaVersion: 1,
    project: input.project,
    phase: input.phase ?? "admitted",
    planRevision: input.planRevision,
    factories: input.factories.map((contract) => ({ contract, status: "planned" as const })),
    tasks: input.tasks.map((spec) => ({
      spec,
      status: "pending" as const,
      leaseId: null,
      lastFencingToken: null,
    })),
    leases: [],
    outbox: [],
    nextFencingToken: 1,
    pausedAt: null,
    cancelledAt: null,
    updatedAt: input.at,
  };
}

/** Ältere Journal-Snapshots ohne `pausedAt` nachziehen (K7-kompatibel). */
export function normalizeFabricProjectRecord(record: FabricProjectRecord): FabricProjectRecord {
  const next = structuredClone(record) as FabricProjectRecord & { pausedAt?: string | null };
  if (!("pausedAt" in next) || next.pausedAt === undefined) next.pausedAt = null;
  return next;
}
