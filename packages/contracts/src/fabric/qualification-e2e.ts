import { z } from "zod";
import {
  FABRIC_SCHEMA_VERSION,
  FabricId,
  GitSha,
  RequirementId,
} from "./common.ts";
import { CompletionReportStatus } from "./integration.ts";

/**
 * EPIC-P96 T96.12 / ADR-0143: Qualifikations-E2E-Bericht (Konzept §15.2).
 * Reale lokale Git-Commits + Package Build/Test — kein LLM, keine Remote-Merges.
 * Bericht trägt SHA / REQ / Kosten für Single vs Fabric 2/4 Worker.
 */

const IsoUtc = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/, "ISO-8601 UTC");

/** Szenario-Arten aus Spur Q / Konzept §15.2. */
export const QualificationScenarioKind = z.enum([
  "feature",
  "bugfix",
  "greenfield",
  "brownfield",
  "crash_cancel",
  "shadow",
  "worker_scale",
  "controlled_fail",
]);
export type QualificationScenarioKind = z.infer<typeof QualificationScenarioKind>;

/** Topology: Single Factory vs Fabric mit Worker-Budget. */
export const QualificationTopology = z.enum(["single", "fabric-2", "fabric-4"]);
export type QualificationTopology = z.infer<typeof QualificationTopology>;

/** Kosten-/Effizienz-Metriken je Szenario (Konzept §15.2, deterministisch). */
export const QualificationCostMetrics = z
  .object({
    schemaVersion: z.literal(FABRIC_SCHEMA_VERSION),
    /** Simulierte Wall-Clock-Ticks (Reconcile-/Lease-Wellen). */
    wallClockTicks: z.number().int().min(0).max(10_000),
    /** Kritischer Pfad in Wellen (parallelisierte Ready-Tasks). */
    criticalPathTicks: z.number().int().min(0).max(10_000),
    /** Verbrauchte Budget-Minuten (Ledger-/Reserve-Sicht). */
    budgetMinutesUsed: z.number().int().min(0).max(10_080),
    /** Geschätzte Token-Einheiten (kein LLM; Fixture-Skala). */
    estimatedTokens: z.number().int().min(0).max(100_000_000),
    /** Menschen-Eingriffe nach Root-Start (Autonomie: 0). */
    humanInterventions: z.number().int().min(0).max(1_000),
    /** Max. parallele Worker in diesem Lauf. */
    maxWorkers: z.number().int().min(1).max(32),
    packageCount: z.number().int().min(1).max(64),
  })
  .strict();
export type QualificationCostMetrics = z.infer<typeof QualificationCostMetrics>;

/** Ein Szenario-Ergebnis mit SHA/REQ-Beleg. */
export const QualificationScenarioResult = z
  .object({
    schemaVersion: z.literal(FABRIC_SCHEMA_VERSION),
    id: FabricId,
    kind: QualificationScenarioKind,
    topology: QualificationTopology,
    status: CompletionReportStatus,
    baseSha: GitSha,
    finalSha: GitSha.nullable().default(null),
    planRevision: z.number().int().positive(),
    satisfiedRequirements: z.array(RequirementId).max(256).default([]),
    blockedRequirements: z.array(RequirementId).max(256).default([]),
    /** AC-IDs, die dieses Szenario primär belegt. */
    coveredAc: z.array(z.string().regex(/^AC-P96-\d+$/)).max(32).default([]),
    /** Q-Matrix-IDs (Konzept §16.4). */
    coveredQ: z.array(z.string().regex(/^Q\d{2}$/)).max(32).default([]),
    costs: QualificationCostMetrics,
    note: z.string().max(2_000).nullable().default(null),
    recordedAt: IsoUtc,
  })
  .strict();
export type QualificationScenarioResult = z.infer<typeof QualificationScenarioResult>;

/** Aggregierter Qualifikationsbericht (T96.12 Deliverable). */
export const QualificationE2EReport = z
  .object({
    schemaVersion: z.literal(FABRIC_SCHEMA_VERSION),
    id: FabricId,
    projectLabel: z.string().min(1).max(200),
    /** Ausgangs-Commit des Worktrees vor dem Qualifikationslauf. */
    worktreeBaseSha: GitSha,
    scenarios: z.array(QualificationScenarioResult).min(1).max(64),
    /** Alle AC-P96-1…13, die mindestens ein Szenario belegt. */
    coveredAc: z.array(z.string().regex(/^AC-P96-\d+$/)).max(32).default([]),
    coveredQ: z.array(z.string().regex(/^Q\d{2}$/)).max(64).default([]),
    /** true nur wenn Pflicht-Szenarien grün und kein stilles completed auf Fail. */
    ok: z.boolean(),
    seed: z.number().int().min(0).max(2_147_483_647),
    recordedAt: IsoUtc,
    note: z.string().max(4_000).nullable().default(null),
  })
  .strict();
export type QualificationE2EReport = z.infer<typeof QualificationE2EReport>;
