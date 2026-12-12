/**
 * EPIC-P96 T96.13b / P112 T112.55: gemeinsame Pfad-/Payload-Helfer für Harness-Emission.
 */
import { createHash } from "node:crypto";
import { resolve, sep } from "node:path";
import type {
  CheckpointBinding as CheckpointBindingT,
  FactoryHarnessEmission as FactoryHarnessEmissionT,
  LearningCurateFeed as LearningCurateFeedT,
  OracleRunObservation as OracleRunObservationT,
  ProvenanceManifest as ProvenanceManifestT,
  SessionCaptureBinding as SessionCaptureBindingT,
  SessionCaptureVerdict as SessionCaptureVerdictT,
} from "@ancientvoid/contracts";
import type { EmitFactoryHarnessBundleInput } from "../application/harness-hooks.ts";
import type { FactoryHarnessBundle as FactoryHarnessBundleT } from "@ancientvoid/contracts";

export const FABRIC_EVIDENCE_PREFIX = ".factory/evidence/fabric/";

export type HarnessEmissionPayloads = {
  sessionCapture: SessionCaptureBindingT;
  checkpointBinding?: CheckpointBindingT | null;
  provenanceProposal: ProvenanceManifestT;
  oracleObservation?: OracleRunObservationT | null;
  learningFeed?: LearningCurateFeedT | null;
};

export type WriteFactoryHarnessFilesInput = EmitFactoryHarnessBundleInput &
  HarnessEmissionPayloads & {
    projectRoot: string;
  };

export type WriteFactoryHarnessFilesResult =
  | {
      ok: true;
      bundle: FactoryHarnessBundleT;
      verdict: SessionCaptureVerdictT;
      written: readonly string[];
    }
  | { ok: false; verdict: SessionCaptureVerdictT };

export type ReadFactoryHarnessFilesResult =
  | {
      ok: true;
      bundle: FactoryHarnessBundleT;
      payloads: HarnessEmissionPayloads;
      digests: Readonly<Record<string, string>>;
    }
  | { ok: false; code: string; detail: string };

export function digestOf(text: string): string {
  return `sha256:${createHash("sha256").update(text, "utf8").digest("hex")}`;
}

export function resolveUnderRoot(projectRoot: string, relativePath: string): string | null {
  if (
    relativePath.includes("..") ||
    relativePath.startsWith("/") ||
    relativePath.includes("\0") ||
    !relativePath.startsWith(FABRIC_EVIDENCE_PREFIX)
  ) {
    return null;
  }
  const root = resolve(projectRoot);
  const abs = resolve(root, relativePath);
  const prefix = root.endsWith(sep) ? root : `${root}${sep}`;
  if (abs !== root && !abs.startsWith(prefix)) return null;
  return abs;
}

export function kindFileName(kind: FactoryHarnessEmissionT["kind"]): string {
  switch (kind) {
    case "session_capture":
      return "session-capture.json";
    case "checkpoint_binding":
      return "checkpoint-binding.json";
    case "provenance_proposal":
      return "provenance-proposal.json";
    case "oracle_observation":
      return "oracle-observation.json";
    case "learning_feed":
      return "learning-feed.json";
    default: {
      const _exhaustive: never = kind;
      return _exhaustive;
    }
  }
}

export function payloadForKind(
  kind: FactoryHarnessEmissionT["kind"],
  payloads: HarnessEmissionPayloads,
): unknown | null {
  switch (kind) {
    case "session_capture":
      return payloads.sessionCapture;
    case "checkpoint_binding":
      return payloads.checkpointBinding ?? null;
    case "provenance_proposal":
      return payloads.provenanceProposal;
    case "oracle_observation":
      return payloads.oracleObservation ?? null;
    case "learning_feed":
      return payloads.learningFeed ?? null;
    default: {
      const _exhaustive: never = kind;
      return _exhaustive;
    }
  }
}

/** Relativer Evidence-Stamm für Attempt (Factory + Hub). */
export function fabricEvidenceAttemptDir(attemptId: string): string {
  return `${FABRIC_EVIDENCE_PREFIX}${attemptId}`;
}
