import {
  FabricLease,
  FabricOutboxEntry,
  type FabricFactoryStatus,
  type FabricLease as FabricLeaseT,
  type FabricOutboxEntry as FabricOutboxEntryT,
  type FabricOutboxKind,
  type FabricProjectPhase,
  type FabricTaskStatus,
  type FactoryContract,
  type ProjectSpec,
  type TaskSpec,
} from "@ancientvoid/contracts";
import {
  factoryDependencyGraph,
  hasCycle,
  resolveReadyFactoryIds,
  resolveReadyTaskIds,
  taskDependencyGraph,
} from "./dag.ts";

/**
 * EPIC-P96 T96.4 / ADR-0143: In-Memory-Projektzustand mit DAG, Leases, Outbox.
 * Persistenz über FabricProjectStore; Reconciler tickt ohne LLM.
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

export type LeaseAcquireResult =
  | { ok: true; lease: FabricLeaseT }
  | { ok: false; reason: string };

export type LeaseFenceResult = { ok: true } | { ok: false; reason: string };

export type OutboxEnqueueResult =
  | { ok: true; entry: FabricOutboxEntryT; created: boolean }
  | { ok: false; reason: string };

const TERMINAL_TASK: ReadonlySet<FabricTaskStatus> = new Set([
  "succeeded",
  "failed",
  "cancelled",
]);
const TERMINAL_FACTORY: ReadonlySet<FabricFactoryStatus> = new Set([
  "accepted",
  "failed",
  "cancelled",
]);
const DONE_FACTORY: ReadonlySet<FabricFactoryStatus> = new Set(["delivered", "accepted"]);
const TERMINAL_PHASE: ReadonlySet<FabricProjectPhase> = new Set([
  "completed",
  "shadowed",
  "blocked",
  "failed",
  "cancelled",
  "budget_exhausted",
]);

function slugId(prefix: string, raw: string): string {
  const body = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  const core = /^[a-z]/.test(body) ? body : `x${body ? `-${body}` : ""}`;
  return `${prefix}-${core}`.slice(0, 64).replace(/-+$/g, "") || `${prefix}-x`;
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

export class FabricProjectRuntime {
  private record: FabricProjectRecord;

  constructor(record: FabricProjectRecord) {
    this.record = normalizeFabricProjectRecord(record);
  }

  snapshot(): FabricProjectRecord {
    return structuredClone(this.record);
  }

  replace(record: FabricProjectRecord): void {
    this.record = normalizeFabricProjectRecord(record);
  }

  phase(): FabricProjectPhase {
    return this.record.phase;
  }

  isTerminal(): boolean {
    return TERMINAL_PHASE.has(this.record.phase);
  }

  /** Nur Tasks in pending/ready/stale, deren DependsOn succeeded sind (AC-P96-3). */
  readyTaskIds(): string[] {
    const eligible = new Set(
      this.record.tasks
        .filter((t) => t.status === "pending" || t.status === "ready" || t.status === "stale")
        .map((t) => t.spec.id),
    );
    const succeeded = new Set(
      this.record.tasks.filter((t) => t.status === "succeeded").map((t) => t.spec.id),
    );
    return resolveReadyTaskIds(
      this.record.tasks.map((t) => t.spec),
      (id) => succeeded.has(id),
      eligible,
    );
  }

  readyFactoryIds(): string[] {
    const eligible = new Set(
      this.record.factories
        .filter((f) => f.status === "planned" || f.status === "ready")
        .map((f) => f.contract.id),
    );
    return resolveReadyFactoryIds(
      this.record.factories.map((f) => f.contract),
      (id) => {
        const node = this.record.factories.find((f) => f.contract.id === id);
        return node ? DONE_FACTORY.has(node.status) : false;
      },
      eligible,
    );
  }

  setPhase(phase: FabricProjectPhase, at: string): void {
    if (this.isTerminal() && phase !== this.record.phase) {
      throw new Error(`Terminales Projekt (${this.record.phase}) ändert Phase nicht nach ${phase}`);
    }
    this.record.phase = phase;
    this.record.updatedAt = at;
  }

  setTaskStatus(taskId: string, status: FabricTaskStatus, at: string): void {
    const node = this.record.tasks.find((t) => t.spec.id === taskId);
    if (!node) throw new Error(`Unbekannter Task ${taskId}`);
    if (TERMINAL_TASK.has(node.status) && status !== node.status) {
      throw new Error(`Terminaler Task ${taskId} (${node.status})`);
    }
    node.status = status;
    this.record.updatedAt = at;
  }

  setFactoryStatus(factoryId: string, status: FabricFactoryStatus, at: string): void {
    const node = this.record.factories.find((f) => f.contract.id === factoryId);
    if (!node) throw new Error(`Unbekannte Factory ${factoryId}`);
    if (TERMINAL_FACTORY.has(node.status) && status !== node.status) {
      throw new Error(`Terminale Factory ${factoryId} (${node.status})`);
    }
    node.status = status;
    this.record.updatedAt = at;
  }

  /**
   * Lease erwerben: Task muss ready sein; Token monoton.
   * Append-before-effect: Caller persistiert danach.
   */
  acquireLease(input: {
    taskId: string;
    holderId: string;
    ttlMs: number;
    at: string;
    leaseId?: string;
  }): LeaseAcquireResult {
    if (this.record.cancelledAt) return { ok: false, reason: "Projekt ist cancelled" };
    if (this.isTerminal()) return { ok: false, reason: `Projekt ist terminal (${this.record.phase})` };
    const node = this.record.tasks.find((t) => t.spec.id === input.taskId);
    if (!node) return { ok: false, reason: `Unbekannter Task ${input.taskId}` };
    if (node.status !== "ready" && node.status !== "pending" && node.status !== "stale") {
      return { ok: false, reason: `Task ${input.taskId} ist ${node.status}, nicht leasebar` };
    }
    const ready = new Set(this.readyTaskIds());
    if (!ready.has(input.taskId)) {
      return { ok: false, reason: `Task ${input.taskId} ist nicht ready (Deps offen)` };
    }
    const active = this.record.leases.find(
      (l) => l.taskId === input.taskId && l.revokedAt === null && Date.parse(l.expiresAt) > Date.parse(input.at),
    );
    if (active) return { ok: false, reason: `Task ${input.taskId} hat aktive Lease ${active.id}` };

    const fencingToken = this.record.nextFencingToken++;
    const expiresAt = new Date(Date.parse(input.at) + input.ttlMs).toISOString();
    const lease = FabricLease.parse({
      schemaVersion: 1,
      id: input.leaseId ?? slugId("lease", `${input.taskId}-${fencingToken}`),
      projectId: this.record.project.id,
      taskId: input.taskId,
      holderId: input.holderId,
      fencingToken,
      acquiredAt: input.at,
      expiresAt,
      revokedAt: null,
    });
    this.record.leases.push(lease);
    node.status = "leased";
    node.leaseId = lease.id;
    node.lastFencingToken = fencingToken;
    this.record.updatedAt = input.at;
    return { ok: true, lease };
  }

  /** Fencing: nur aktuelles Token darf Ergebnis liefern. Mit `at` gilt auch die Frist der Lease (T96.18). */
  assertFence(taskId: string, fencingToken: number, at?: string): LeaseFenceResult {
    const node = this.record.tasks.find((t) => t.spec.id === taskId);
    if (!node) return { ok: false, reason: `Unbekannter Task ${taskId}` };
    if (node.lastFencingToken !== fencingToken) {
      return { ok: false, reason: `Stale fencing token ${fencingToken} (aktuell ${node.lastFencingToken})` };
    }
    const lease = this.record.leases.find((l) => l.id === node.leaseId);
    if (!lease || lease.revokedAt !== null) {
      return { ok: false, reason: `Keine aktive Lease für Task ${taskId}` };
    }
    if (lease.fencingToken !== fencingToken) {
      return { ok: false, reason: `Fencing mismatch lease=${lease.fencingToken} got=${fencingToken}` };
    }
    if (at !== undefined && Date.parse(lease.expiresAt) <= Date.parse(at)) {
      return { ok: false, reason: `Lease ${lease.id} abgelaufen (${lease.expiresAt})` };
    }
    return { ok: true };
  }

  revokeLease(leaseId: string, at: string, reasonStatus: FabricTaskStatus = "stale"): void {
    const lease = this.record.leases.find((l) => l.id === leaseId);
    if (!lease || lease.revokedAt) return;
    lease.revokedAt = at;
    const node = this.record.tasks.find((t) => t.spec.id === lease.taskId);
    if (node && (node.status === "leased" || node.status === "running")) {
      node.status = reasonStatus;
      node.leaseId = null;
    }
    this.record.updatedAt = at;
  }

  /** Abgelaufene Leases widerrufen (Reconciler). */
  recoverExpiredLeases(at: string): string[] {
    const recovered: string[] = [];
    const now = Date.parse(at);
    for (const lease of this.record.leases) {
      if (lease.revokedAt) continue;
      if (Date.parse(lease.expiresAt) > now) continue;
      this.revokeLease(lease.id, at, "stale");
      recovered.push(lease.id);
    }
    return recovered;
  }

  enqueueOutbox(input: {
    idempotencyKey: string;
    kind: FabricOutboxKind;
    payload?: FabricOutboxEntryT["payload"];
    at: string;
    id?: string;
  }): OutboxEnqueueResult {
    const existing = this.record.outbox.find((e) => e.idempotencyKey === input.idempotencyKey);
    if (existing) return { ok: true, entry: existing, created: false };
    const entry = FabricOutboxEntry.parse({
      schemaVersion: 1,
      id: input.id ?? slugId("outbox", input.idempotencyKey),
      projectId: this.record.project.id,
      idempotencyKey: input.idempotencyKey,
      kind: input.kind,
      payload: input.payload ?? {},
      createdAt: input.at,
      dispatchedAt: null,
      completedAt: null,
    });
    this.record.outbox.push(entry);
    this.record.updatedAt = input.at;
    return { ok: true, entry, created: true };
  }

  markOutboxDispatched(id: string, at: string): boolean {
    const entry = this.record.outbox.find((e) => e.id === id);
    if (!entry) return false;
    if (entry.dispatchedAt) return false;
    entry.dispatchedAt = at;
    this.record.updatedAt = at;
    return true;
  }

  markOutboxCompleted(id: string, at: string): boolean {
    const entry = this.record.outbox.find((e) => e.id === id);
    if (!entry) return false;
    if (entry.completedAt) return false;
    if (!entry.dispatchedAt) entry.dispatchedAt = at;
    entry.completedAt = at;
    this.record.updatedAt = at;
    return true;
  }

  pendingOutbox(): FabricOutboxEntryT[] {
    return this.record.outbox.filter((e) => e.completedAt === null);
  }

  isPaused(): boolean {
    return this.record.pausedAt !== null && !this.record.cancelledAt;
  }

  /**
   * Soft-Stop (T96.11): Reconciler/Dispatch pausieren; Zustand bleibt rekonstruierbar.
   * Terminales oder bereits cancelled Projekt lässt sich nicht pausieren.
   */
  pause(at: string): { ok: true } | { ok: false; reason: string } {
    if (this.record.cancelledAt) return { ok: false, reason: "Projekt ist cancelled" };
    if (this.isTerminal()) return { ok: false, reason: `Projekt ist terminal (${this.record.phase})` };
    if (this.record.pausedAt) return { ok: true };
    this.record.pausedAt = at;
    this.record.updatedAt = at;
    return { ok: true };
  }

  /** Soft-Resume: nur nach pause; Cancel bleibt endgültig. */
  resume(at: string): { ok: true } | { ok: false; reason: string } {
    if (this.record.cancelledAt) return { ok: false, reason: "Projekt ist cancelled" };
    if (this.isTerminal()) return { ok: false, reason: `Projekt ist terminal (${this.record.phase})` };
    if (!this.record.pausedAt) return { ok: false, reason: "Projekt ist nicht pausiert" };
    this.record.pausedAt = null;
    this.record.updatedAt = at;
    return { ok: true };
  }

  /**
   * Cancel propagiert: neue Arbeit stoppt, Leases revoke, Tasks/Factories non-terminal → cancelled.
   * Outbox: project.cancel einmalig.
   */
  cancel(at: string): void {
    if (this.record.cancelledAt) return;
    this.record.cancelledAt = at;
    this.record.pausedAt = null;
    this.record.phase = "cancelled";
    for (const lease of this.record.leases) {
      if (!lease.revokedAt) lease.revokedAt = at;
    }
    for (const task of this.record.tasks) {
      if (!TERMINAL_TASK.has(task.status)) {
        task.status = "cancelled";
        task.leaseId = null;
      }
    }
    for (const factory of this.record.factories) {
      if (!TERMINAL_FACTORY.has(factory.status)) factory.status = "cancelled";
    }
    this.enqueueOutbox({
      idempotencyKey: `project.cancel:${this.record.project.id}`,
      kind: "project.cancel",
      payload: { projectId: this.record.project.id },
      at,
    });
    this.record.updatedAt = at;
  }
}
