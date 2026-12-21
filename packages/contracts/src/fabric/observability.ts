import { z } from "zod";
import { FABRIC_SCHEMA_VERSION, FabricBudget, FabricId, ReqId } from "./common.ts";
import { CaptureStatus, SyncStatus } from "./provenance.ts";
import { FabricFactoryStatus, FabricProjectPhase, FabricTaskStatus } from "./state.ts";
import { EvidenceResult } from "./evidence.ts";

/**
 * EPIC-P96 T96.11 / ADR-0143 / AC-P96-11: lesbare Projektprojektion für CLI/UI.
 * Keine Runtime-Interna — nur Graph, Budget, Evidence, Blocker, Capture/Sync, Abschluss.
 */

export const FabricTopologyMode = z.enum(["single", "fabric"]);
export type FabricTopologyMode = z.infer<typeof FabricTopologyMode>;

export const FabricDagNodeKind = z.enum(["factory", "task"]);
export type FabricDagNodeKind = z.infer<typeof FabricDagNodeKind>;

export const FabricDagNode = z
  .object({
    id: FabricId,
    kind: FabricDagNodeKind,
    status: z.string().min(1).max(40),
    dependsOn: z.array(FabricId).max(64).default([]),
    factoryId: FabricId.nullable().default(null),
    requirements: z.array(ReqId).max(64).default([]),
  })
  .strict();
export type FabricDagNode = z.infer<typeof FabricDagNode>;

export const FabricBlockerCode = z.enum([
  "paused",
  "cancelled",
  "phase",
  "factory",
  "task",
  "evidence",
  "budget",
  "capture",
  "lease",
]);
export type FabricBlockerCode = z.infer<typeof FabricBlockerCode>;

export const FabricBlocker = z
  .object({
    code: FabricBlockerCode,
    message: z.string().min(1).max(400),
    ref: z.string().min(1).max(120).nullable().default(null),
  })
  .strict();
export type FabricBlocker = z.infer<typeof FabricBlocker>;

/** Rest-Budget: kann bis auf 0 sinken (alles vergeben), anders als der Deckel (T96.17). */
const FabricBudgetRemaining = FabricBudget.extend({
  maxActiveAgents: z.number().int().min(0).max(32),
  maxRuntimeMinutes: z.number().int().min(0).max(10_080),
}).strict();

export const FabricBudgetView = z
  .object({
    root: FabricBudget,
    remainingSpendable: FabricBudgetRemaining.nullable().default(null),
    remainingReserveMinutes: z.number().int().min(0).max(1_440).nullable().default(null),
    activeReservations: z.number().int().min(0).max(256).default(0),
  })
  .strict();
export type FabricBudgetView = z.infer<typeof FabricBudgetView>;

export const FabricEvidenceCounts = z
  .object({
    total: z.number().int().min(0),
    pass: z.number().int().min(0).default(0),
    fail: z.number().int().min(0).default(0),
    stale: z.number().int().min(0).default(0),
    unknown: z.number().int().min(0).default(0),
  })
  .strict();
export type FabricEvidenceCounts = z.infer<typeof FabricEvidenceCounts>;

export const FabricEvidenceEntryView = z
  .object({
    id: z.string().min(1).max(120),
    requirement: z.string().min(1).max(80),
    factoryId: FabricId,
    taskId: FabricId.nullable().default(null),
    result: EvidenceResult,
  })
  .strict();
export type FabricEvidenceEntryView = z.infer<typeof FabricEvidenceEntryView>;

export const FabricCaptureSyncView = z
  .object({
    captureStatus: CaptureStatus,
    syncStatus: SyncStatus,
    /** T96.13a: ready | unavailable nach Probe; deferred nur Legacy ohne Adapter. */
    entireAdapter: z.enum(["ready", "deferred", "unavailable"]).default("deferred"),
    note: z.string().max(400).nullable().default(null),
  })
  .strict();
export type FabricCaptureSyncView = z.infer<typeof FabricCaptureSyncView>;

export const FabricCompletionView = z
  .object({
    status: z.enum(["none", "completed", "shadowed", "blocked", "failed", "cancelled", "budget_exhausted"]),
    reportId: FabricId.nullable().default(null),
    humanInterventions: z.number().int().min(0).default(0),
    estimatedCostMinutes: z.number().int().min(0).nullable().default(null),
  })
  .strict();
export type FabricCompletionView = z.infer<typeof FabricCompletionView>;

/** Volle Projektprojektion — Q23: Abschluss nur mit Graph/Budget/Blocker-Sichtbarkeit. */
export const FabricProjectView = z
  .object({
    schemaVersion: z.literal(FABRIC_SCHEMA_VERSION),
    projectId: FabricId,
    rootIntent: z.string().min(1).max(500),
    phase: FabricProjectPhase,
    planRevision: z.number().int().nonnegative(),
    topology: FabricTopologyMode,
    paused: z.boolean(),
    pausedAt: z.string().nullable().default(null),
    cancelledAt: z.string().nullable().default(null),
    updatedAt: z.string().min(1),
    readyTaskIds: z.array(FabricId).max(256).default([]),
    readyFactoryIds: z.array(FabricId).max(64).default([]),
    dag: z.array(FabricDagNode).max(512),
    budget: FabricBudgetView,
    evidence: z
      .object({
        counts: FabricEvidenceCounts,
        entries: z.array(FabricEvidenceEntryView).max(256).default([]),
      })
      .strict(),
    blockers: z.array(FabricBlocker).max(64).default([]),
    captureSync: FabricCaptureSyncView,
    completion: FabricCompletionView,
    factoryStatuses: z.record(z.string(), FabricFactoryStatus).default({}),
    taskStatuses: z.record(z.string(), FabricTaskStatus).default({}),
  })
  .strict();
export type FabricProjectView = z.infer<typeof FabricProjectView>;

export const FabricProjectSummary = z
  .object({
    projectId: FabricId,
    phase: FabricProjectPhase,
    topology: FabricTopologyMode,
    paused: z.boolean(),
    blockerCount: z.number().int().min(0),
    updatedAt: z.string().min(1),
    rootIntent: z.string().min(1).max(500),
  })
  .strict();
export type FabricProjectSummary = z.infer<typeof FabricProjectSummary>;
