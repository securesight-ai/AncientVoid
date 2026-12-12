/**
 * EPIC-P96 T96.8: Integration Controller — kombinierter Kandidat, Release-Gate,
 * CAS/Merge-Queue, Abschlussbericht. Keine Builder-Promotion.
 * P112 T112.54: Kandidat-Bau in integration-candidate.ts (N11 ≤400).
 */
import {
  CompletionReport,
  FABRIC_SCHEMA_VERSION,
  type CompletionReport as CompletionReportT,
  type Evidence,
  type IntegrationCandidate as IntegrationCandidateT,
  type ProjectSpec,
  type ProvenanceValidation,
  type ReleaseGateVerdict,
  type SyncStatus,
} from "@ancientvoid/contracts";
import { FabricMergeQueue, type CasPromoteResult, type MergeEnqueueResult } from "../domain/merge-queue.ts";
import type { FabricProjectRuntime } from "../domain/project-runtime.ts";
import {
  evaluateReleaseGate,
  type EvaluateReleaseGateInput,
  type ReleaseGateActor,
} from "../domain/release-gate.ts";
import { slugId } from "./integration-candidate.ts";

export {
  buildCombinedCandidate,
  ownershipConflicts,
  type ConstituentOffer,
} from "./integration-candidate.ts";

export interface IntegrateAndEnqueueInput {
  project: ProjectSpec;
  candidate: IntegrationCandidateT;
  evidence: readonly Evidence[];
  observedTargetSha: string;
  actor: ReleaseGateActor;
  provenancePresent?: boolean;
  provenanceValidation?: ProvenanceValidation;
  syncStatus?: SyncStatus;
  cancelled?: boolean;
  /** T96.15: Runner-Allowlist des Hub — reicht das Gate durch. */
  trustedRunnerIds?: readonly string[];
  at: string;
  /** Optional: Outbox an Runtime anhängen (idempotent). */
  runtime?: FabricProjectRuntime;
}

export type IntegrateAndEnqueueResult =
  | {
      ok: true;
      gate: ReleaseGateVerdict;
      enqueue: Extract<MergeEnqueueResult, { ok: true }>;
    }
  | {
      ok: false;
      gate: ReleaseGateVerdict;
      report: CompletionReportT;
    };

export interface FinalizePromotionInput {
  project: ProjectSpec;
  entryId: string;
  observedTipSha: string;
  /** Finaler SHA nach Merge (oft = candidateSha oder Merge-Commit). */
  finalSha: string;
  gate: ReleaseGateVerdict;
  evidenceIds: readonly string[];
  planRevision: number;
  at: string;
  runtime?: FabricProjectRuntime;
  note?: string | null;
}

export type FinalizePromotionResult =
  | { ok: true; cas: Extract<CasPromoteResult, { ok: true }>; report: CompletionReportT }
  | { ok: false; cas: Extract<CasPromoteResult, { ok: false }>; report: CompletionReportT };

function promoteIdempotencyKey(candidate: IntegrationCandidateT): string {
  return `integration.promote:${candidate.projectId}:${candidate.combinedSha}:r${candidate.planRevision}`;
}

function reportIdempotencyKey(projectId: string, status: string, sha: string | null): string {
  return `integration.report:${projectId}:${status}:${sha ?? "none"}`;
}

function buildCompletionReport(input: {
  project: ProjectSpec;
  status: CompletionReportT["status"];
  finalSha: string | null;
  planRevision: number;
  satisfied: readonly string[];
  blocked: readonly string[];
  evidenceIds: readonly string[];
  mergeIdempotencyKey?: string | null;
  note?: string | null;
  at: string;
  id?: string;
}): CompletionReportT {
  return CompletionReport.parse({
    schemaVersion: FABRIC_SCHEMA_VERSION,
    id: input.id ?? slugId("report", `${input.project.id}-${input.status}`),
    projectId: input.project.id,
    status: input.status,
    finalSha: input.finalSha,
    baseSha: input.project.target.baseSha,
    targetRef: input.project.target.targetRef,
    planRevision: input.planRevision,
    satisfiedRequirements: [...input.satisfied],
    blockedRequirements: [...input.blocked],
    evidenceIds: [...input.evidenceIds],
    mergeIdempotencyKey: input.mergeIdempotencyKey ?? null,
    note: input.note ?? null,
    recordedAt: input.at,
  });
}

export class FabricIntegrationController {
  readonly queue: FabricMergeQueue;

  constructor(queue: FabricMergeQueue = new FabricMergeQueue()) {
    this.queue = queue;
  }

  evaluateGate(input: EvaluateReleaseGateInput): ReleaseGateVerdict {
    return evaluateReleaseGate(input);
  }

  /**
   * Gate → bei ok Enqueue + Outbox; sonst blocked CompletionReport (kein Merge).
   */
  integrateAndEnqueue(input: IntegrateAndEnqueueInput): IntegrateAndEnqueueResult {
    const gateInput: EvaluateReleaseGateInput = {
      project: input.project,
      candidate: input.candidate,
      evidence: input.evidence,
      observedTargetSha: input.observedTargetSha,
      actor: input.actor,
    };
    if (input.provenancePresent !== undefined) gateInput.provenancePresent = input.provenancePresent;
    if (input.provenanceValidation !== undefined) gateInput.provenanceValidation = input.provenanceValidation;
    if (input.syncStatus !== undefined) gateInput.syncStatus = input.syncStatus;
    if (input.cancelled !== undefined) gateInput.cancelled = input.cancelled;
    if (input.trustedRunnerIds !== undefined) gateInput.trustedRunnerIds = input.trustedRunnerIds;
    const gate = evaluateReleaseGate(gateInput);

    if (!gate.ok) {
      const status =
        gate.code === "promotion_shadowed"
          ? "shadowed"
          : gate.code === "cancelled"
            ? "cancelled"
            : "blocked";
      const report = buildCompletionReport({
        project: input.project,
        status,
        finalSha: null,
        planRevision: input.candidate.planRevision,
        satisfied: gate.satisfied,
        blocked: gate.blocked.length > 0 ? gate.blocked : input.project.requirements,
        evidenceIds: input.evidence.map((e) => e.id),
        note: gate.detail,
        at: input.at,
      });
      if (input.runtime && !input.runtime.isTerminal()) {
        const phase =
          status === "shadowed" ? "shadowed" : status === "cancelled" ? "cancelled" : "blocked";
        try {
          input.runtime.setPhase(phase, input.at);
        } catch {
          /* terminal race */
        }
        input.runtime.enqueueOutbox({
          idempotencyKey: reportIdempotencyKey(input.project.id, status, null),
          kind: "integration.report",
          payload: { reportId: report.id, status, code: gate.code },
          at: input.at,
        });
      }
      return { ok: false, gate, report };
    }

    const key = promoteIdempotencyKey(input.candidate);
    const enqueue = this.queue.enqueue({
      projectId: input.project.id,
      candidateId: input.candidate.id,
      expectedBaseSha: input.candidate.baseSha,
      candidateSha: input.candidate.combinedSha,
      idempotencyKey: key,
      at: input.at,
    });
    if (!enqueue.ok) {
      const report = buildCompletionReport({
        project: input.project,
        status: "failed",
        finalSha: null,
        planRevision: input.candidate.planRevision,
        satisfied: gate.satisfied,
        blocked: gate.blocked,
        evidenceIds: input.evidence.map((e) => e.id),
        note: enqueue.reason,
        at: input.at,
      });
      return { ok: false, gate: { ...gate, ok: false, code: "combined_fail", detail: enqueue.reason }, report };
    }

    if (input.runtime) {
      if (input.runtime.phase() !== "promoting" && !input.runtime.isTerminal()) {
        input.runtime.setPhase("promoting", input.at);
      }
      input.runtime.enqueueOutbox({
        idempotencyKey: key,
        kind: "integration.promote",
        payload: {
          entryId: enqueue.entry.id,
          candidateSha: input.candidate.combinedSha,
          expectedBaseSha: input.candidate.baseSha,
        },
        at: input.at,
      });
    }

    return { ok: true, gate, enqueue };
  }

  /**
   * CAS-Promotion aus der Queue. Bei Tip-Drift: cas_failed + blocked Report,
   * kein Merge (Q15/Q16). Erneuter Aufruf nach merged → same report, no double.
   */
  finalizePromotion(input: FinalizePromotionInput): FinalizePromotionResult {
    const cas = this.queue.attemptCas({
      entryId: input.entryId,
      observedTipSha: input.observedTipSha,
      finalSha: input.finalSha,
      at: input.at,
    });

    if (!cas.ok) {
      if (cas.reason === "already_merged" && cas.entry) {
        return {
          ok: true,
          cas: { ok: true, entry: cas.entry },
          report: buildCompletionReport({
            project: input.project,
            status: "completed",
            finalSha: cas.entry.finalSha,
            planRevision: input.planRevision,
            satisfied: input.gate.satisfied,
            blocked: [],
            evidenceIds: input.evidenceIds,
            mergeIdempotencyKey: cas.entry.idempotencyKey,
            note: "Idempotent: Merge bereits journalisiert",
            at: cas.entry.mergedAt ?? input.at,
          }),
        };
      }

      const status = cas.reason === "cancelled" ? "cancelled" : "blocked";
      const report = buildCompletionReport({
        project: input.project,
        status,
        finalSha: null,
        planRevision: input.planRevision,
        satisfied: input.gate.satisfied,
        blocked: input.gate.blocked,
        evidenceIds: input.evidenceIds,
        mergeIdempotencyKey: cas.entry?.idempotencyKey ?? null,
        note: cas.detail,
        at: input.at,
      });

      if (input.runtime && !input.runtime.isTerminal()) {
        try {
          input.runtime.setPhase(status === "cancelled" ? "cancelled" : "blocked", input.at);
        } catch {
          /* ignore */
        }
        input.runtime.enqueueOutbox({
          idempotencyKey: reportIdempotencyKey(input.project.id, status, null),
          kind: "integration.report",
          payload: { status, reason: cas.reason },
          at: input.at,
        });
      }
      return { ok: false, cas, report };
    }

    const report = buildCompletionReport({
      project: input.project,
      status: "completed",
      finalSha: cas.entry.finalSha,
      planRevision: input.planRevision,
      satisfied: input.gate.satisfied,
      blocked: [],
      evidenceIds: input.evidenceIds,
      mergeIdempotencyKey: cas.entry.idempotencyKey,
      note: input.note ?? "Integration CAS merged",
      at: input.at,
    });

    if (input.runtime && !input.runtime.isTerminal()) {
      input.runtime.setPhase("completed", input.at);
      input.runtime.enqueueOutbox({
        idempotencyKey: reportIdempotencyKey(input.project.id, "completed", cas.entry.finalSha),
        kind: "integration.report",
        payload: {
          reportId: report.id,
          status: "completed",
          finalSha: cas.entry.finalSha ?? "",
        },
        at: input.at,
      });
      const promote = input.runtime
        .snapshot()
        .outbox.find((e) => e.idempotencyKey === cas.entry.idempotencyKey);
      if (promote) {
        input.runtime.markOutboxDispatched(promote.id, input.at);
        input.runtime.markOutboxCompleted(promote.id, input.at);
      }
    }

    return { ok: true, cas, report };
  }
}
