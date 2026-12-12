/**
 * EPIC-P96 T96.13b / P112 T112.55: Hub liest Harness-Evidence.
 */
import { readFile } from "node:fs/promises";
import {
  CheckpointBinding,
  FactoryHarnessBundle,
  LearningCurateFeed,
  OracleRunObservation,
  ProvenanceManifest,
  SessionCaptureBinding,
  type CheckpointBinding as CheckpointBindingT,
  type LearningCurateFeed as LearningCurateFeedT,
  type OracleRunObservation as OracleRunObservationT,
  type ProvenanceManifest as ProvenanceManifestT,
  type SessionCaptureBinding as SessionCaptureBindingT,
} from "@ancientvoid/contracts";
import {
  FABRIC_EVIDENCE_PREFIX,
  digestOf,
  resolveUnderRoot,
  type ReadFactoryHarnessFilesResult,
} from "./harness-emission-shared.ts";

/**
 * Hub-seitiges Lesen: Bundle + Payloads aus projectRoot validieren.
 */
export async function readFactoryHarnessFiles(
  projectRoot: string,
  attemptId: string,
): Promise<ReadFactoryHarnessFilesResult> {
  const bundleRel = `${FABRIC_EVIDENCE_PREFIX}${attemptId}/bundle.json`;
  const bundleAbs = resolveUnderRoot(projectRoot, bundleRel);
  if (!bundleAbs) {
    return { ok: false, code: "path_invalid", detail: "attemptId/Pfad ungültig" };
  }

  let bundleRaw: string;
  try {
    bundleRaw = await readFile(bundleAbs, "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") {
      return { ok: false, code: "bundle_missing", detail: `${bundleRel} fehlt` };
    }
    throw err;
  }

  let bundleJson: unknown;
  try {
    bundleJson = JSON.parse(bundleRaw);
  } catch {
    return { ok: false, code: "bundle_invalid", detail: "bundle.json ist kein JSON" };
  }

  const bundleParsed = FactoryHarnessBundle.safeParse(bundleJson);
  if (!bundleParsed.success) {
    return {
      ok: false,
      code: "bundle_schema",
      detail: bundleParsed.error.issues[0]?.message ?? "bundle Schema",
    };
  }
  const bundle = bundleParsed.data;
  if (bundle.attemptId !== attemptId) {
    return {
      ok: false,
      code: "attempt_mismatch",
      detail: `bundle.attemptId=${bundle.attemptId} ≠ ${attemptId}`,
    };
  }

  const digests: Record<string, string> = {};
  let sessionCapture: SessionCaptureBindingT | null = null;
  let checkpointBinding: CheckpointBindingT | null = null;
  let provenanceProposal: ProvenanceManifestT | null = null;
  let oracleObservation: OracleRunObservationT | null = null;
  let learningFeed: LearningCurateFeedT | null = null;

  for (const emission of bundle.emissions) {
    const abs = resolveUnderRoot(projectRoot, emission.relativePath);
    if (!abs) {
      return {
        ok: false,
        code: "path_invalid",
        detail: `Emissionspfad ungültig: ${emission.relativePath}`,
      };
    }
    let text: string;
    try {
      text = await readFile(abs, "utf8");
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") {
        return {
          ok: false,
          code: "file_missing",
          detail: `${emission.relativePath} fehlt`,
        };
      }
      throw err;
    }
    const got = digestOf(text);
    digests[emission.kind] = got;
    if (emission.digest && emission.digest !== got) {
      return {
        ok: false,
        code: "digest_mismatch",
        detail: `${emission.kind}: Digest stimmt nicht`,
      };
    }
    let value: unknown;
    try {
      value = JSON.parse(text);
    } catch {
      return {
        ok: false,
        code: "file_invalid",
        detail: `${emission.relativePath} ist kein JSON`,
      };
    }
    switch (emission.kind) {
      case "session_capture": {
        const p = SessionCaptureBinding.safeParse(value);
        if (!p.success) {
          return { ok: false, code: "payload_schema", detail: "session_capture" };
        }
        sessionCapture = p.data;
        break;
      }
      case "checkpoint_binding": {
        const p = CheckpointBinding.safeParse(value);
        if (!p.success) {
          return { ok: false, code: "payload_schema", detail: "checkpoint_binding" };
        }
        checkpointBinding = p.data;
        break;
      }
      case "provenance_proposal": {
        const p = ProvenanceManifest.safeParse(value);
        if (!p.success) {
          return { ok: false, code: "payload_schema", detail: "provenance_proposal" };
        }
        provenanceProposal = p.data;
        break;
      }
      case "oracle_observation": {
        const p = OracleRunObservation.safeParse(value);
        if (!p.success) {
          return { ok: false, code: "payload_schema", detail: "oracle_observation" };
        }
        oracleObservation = p.data;
        break;
      }
      case "learning_feed": {
        const p = LearningCurateFeed.safeParse(value);
        if (!p.success) {
          return { ok: false, code: "payload_schema", detail: "learning_feed" };
        }
        learningFeed = p.data;
        break;
      }
      default: {
        const _exhaustive: never = emission.kind;
        return { ok: false, code: "unknown_kind", detail: String(_exhaustive) };
      }
    }
  }

  if (!sessionCapture || !provenanceProposal) {
    return {
      ok: false,
      code: "payload_incomplete",
      detail: "session_capture und provenance_proposal sind Pflicht",
    };
  }

  return {
    ok: true,
    bundle,
    payloads: {
      sessionCapture,
      checkpointBinding,
      provenanceProposal,
      oracleObservation,
      learningFeed,
    },
    digests,
  };
}


