import {
  FabricProjectView,
  type CaptureStatus,
  type FabricProjectSummary,
  type FabricProjectView as FabricProjectViewT,
  type SyncStatus,
} from "@ancientvoid/contracts";
import type { FabricEvidenceRef } from "./evidence-index.ts";
import { FabricBudgetLedger } from "./budget-ledger.ts";
import { FabricProjectRuntime, type FabricProjectRecord } from "./project-runtime.ts";

/**
 * EPIC-P96 T96.11 / AC-P96-11 / Q23: deterministische Projektprojektion für CLI/UI.
 * T96.13a: EntireAdapter-Status (ready/unavailable) steuert Capture-Blocker;
 * deferred bleibt Legacy-transparent ohne stillen Downgrade.
 */

export interface BuildFabricProjectViewInput {
  record: FabricProjectRecord;
  evidence?: readonly FabricEvidenceRef[];
  /** Optional frisches Ledger; sonst nur Root-Budget aus Spec. */
  budgetLedger?: FabricBudgetLedger;
  captureStatus?: CaptureStatus;
  syncStatus?: SyncStatus;
  entireAdapter?: "ready" | "deferred" | "unavailable";
  captureNote?: string | null;
  humanInterventions?: number;
  estimatedCostMinutes?: number | null;
  reportId?: string | null;
}

function completionStatus(
  phase: FabricProjectRecord["phase"],
): FabricProjectViewT["completion"]["status"] {
  switch (phase) {
    case "completed":
    case "shadowed":
    case "blocked":
    case "failed":
    case "cancelled":
    case "budget_exhausted":
      return phase;
    default:
      return "none";
  }
}

/** Rein: Record (+ optionale Evidence/Budget) → validierte View (Q23). */
export function buildFabricProjectView(input: BuildFabricProjectViewInput): FabricProjectViewT {
  const runtime = new FabricProjectRuntime(input.record);
  const snap = runtime.snapshot();
  const factories = snap.factories;
  const tasks = snap.tasks;
  const topology = factories.length <= 1 ? "single" : "fabric";

  const dag = [
    ...factories.map((f) => ({
      id: f.contract.id,
      kind: "factory" as const,
      status: f.status,
      dependsOn: [...f.contract.dependencies],
      factoryId: null,
      requirements: [...f.contract.requirements],
    })),
    ...tasks.map((t) => ({
      id: t.spec.id,
      kind: "task" as const,
      status: t.status,
      dependsOn: [...t.spec.dependsOn],
      factoryId: t.spec.factoryId,
      requirements: [...t.spec.requirements],
    })),
  ];

  const evidence = [...(input.evidence ?? [])];
  const counts = { total: evidence.length, pass: 0, fail: 0, stale: 0, unknown: 0 };
  for (const e of evidence) {
    if (e.result === "pass") counts.pass += 1;
    else if (e.result === "fail") counts.fail += 1;
    else if (e.result === "stale") counts.stale += 1;
    else counts.unknown += 1;
  }

  const ledger = input.budgetLedger ?? new FabricBudgetLedger(snap.project.budget);
  const blockers: FabricProjectViewT["blockers"] = [];
  if (snap.pausedAt) {
    blockers.push({ code: "paused", message: "Projekt pausiert (Stop) — Resume setzt fort", ref: snap.project.id });
  }
  if (snap.cancelledAt) {
    blockers.push({ code: "cancelled", message: "Projekt cancelled — Cancel propagiert", ref: snap.project.id });
  }
  if (snap.phase === "blocked" || snap.phase === "budget_exhausted" || snap.phase === "failed") {
    blockers.push({ code: "phase", message: `Phase ${snap.phase}`, ref: snap.project.id });
  }
  for (const f of factories) {
    if (f.status === "blocked" || f.status === "failed") {
      blockers.push({ code: "factory", message: `Factory ${f.contract.id}: ${f.status}`, ref: f.contract.id });
    }
  }
  for (const t of tasks) {
    if (t.status === "failed") {
      blockers.push({ code: "task", message: `Task ${t.spec.id}: failed`, ref: t.spec.id });
    }
  }
  const remaining = ledger.remainingSpendable();
  if (remaining.maxRuntimeMinutes <= 0 && snap.phase !== "completed" && snap.phase !== "shadowed") {
    blockers.push({ code: "budget", message: "Spendable-Runtime erschöpft", ref: snap.project.id });
  }
  const entireAdapter = input.entireAdapter ?? "deferred";
  const captureStatus =
    input.captureStatus ??
    (entireAdapter === "deferred" ? "not-applicable" : entireAdapter === "unavailable" ? "unavailable" : "pending");
  const syncStatus =
    input.syncStatus ?? (entireAdapter === "deferred" ? "not-required" : "local");
  const requiredCapture =
    snap.project.provenanceProfile === "required" &&
    (entireAdapter === "ready" || entireAdapter === "unavailable") &&
    (captureStatus === "unavailable" || captureStatus === "pending");
  if (requiredCapture) {
    blockers.push({
      code: "capture",
      message: input.captureNote ?? "Capture fehlt oder steht aus (required)",
      ref: snap.project.id,
    });
  } else if (entireAdapter === "ready" && (captureStatus === "unavailable" || captureStatus === "pending")) {
    blockers.push({
      code: "capture",
      message: input.captureNote ?? "Capture fehlt oder steht aus",
      ref: snap.project.id,
    });
  }
  const now = Date.parse(snap.updatedAt);
  for (const lease of snap.leases) {
    if (lease.revokedAt) continue;
    if (Date.parse(lease.expiresAt) <= now) {
      blockers.push({ code: "lease", message: `Lease ${lease.id} abgelaufen`, ref: lease.id });
    }
  }
  // Evidence-Blocker zuletzt: die View listet höchstens 64 (Schema), und Phase, Budget, Capture
  // oder Lease dürfen nicht hinter 100 stale Evidence-Einträgen verschwinden. counts trägt die Wahrheit.
  for (const e of evidence) {
    if (e.result === "stale" || e.result === "unknown" || e.result === "fail") {
      blockers.push({
        code: "evidence",
        message: `Evidence ${e.id}: ${e.result}`,
        ref: e.id,
      });
    }
  }

  const view = {
    schemaVersion: 1 as const,
    projectId: snap.project.id,
    rootIntent: snap.project.rootIntent,
    phase: snap.phase,
    planRevision: snap.planRevision,
    topology,
    paused: runtime.isPaused(),
    pausedAt: snap.pausedAt,
    cancelledAt: snap.cancelledAt,
    updatedAt: snap.updatedAt,
    readyTaskIds: runtime.readyTaskIds(),
    readyFactoryIds: runtime.readyFactoryIds(),
    dag,
    budget: {
      root: snap.project.budget,
      remainingSpendable: remaining,
      remainingReserveMinutes: ledger.remainingReserveMinutes(),
      activeReservations: ledger.reservations().length,
    },
    evidence: {
      counts,
      entries: evidence.slice(0, 256).map((e) => ({
        id: e.id,
        requirement: e.requirement,
        factoryId: e.factoryId,
        taskId: e.taskId,
        result: e.result,
      })),
    },
    blockers: blockers.slice(0, 64),
    captureSync: {
      captureStatus,
      syncStatus,
      entireAdapter,
      note:
        input.captureNote ??
        (entireAdapter === "deferred"
          ? "EntireAdapter nicht angebunden"
          : entireAdapter === "unavailable"
            ? "Entire unavailable (air-gapped/local)"
            : null),
    },
    completion: {
      status: completionStatus(snap.phase),
      reportId: input.reportId ?? null,
      humanInterventions: input.humanInterventions ?? 0,
      estimatedCostMinutes: input.estimatedCostMinutes ?? null,
    },
    factoryStatuses: Object.fromEntries(factories.map((f) => [f.contract.id, f.status])),
    taskStatuses: Object.fromEntries(tasks.map((t) => [t.spec.id, t.status])),
  };

  return FabricProjectView.parse(view);
}

export function toFabricProjectSummary(view: FabricProjectViewT): FabricProjectSummary {
  return {
    projectId: view.projectId,
    phase: view.phase,
    topology: view.topology,
    paused: view.paused,
    blockerCount: view.blockers.length,
    updatedAt: view.updatedAt,
    rootIntent: view.rootIntent,
  };
}
