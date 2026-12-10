import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve, sep } from "node:path";
import {
  CheckpointBinding,
  FactoryHarnessBundle,
  LearningCurateFeed,
  OracleRunObservation,
  ProvenanceManifest,
  SessionCaptureBinding,
  type CheckpointBinding as CheckpointBindingT,
  type FactoryHarnessBundle as FactoryHarnessBundleT,
  type FactoryHarnessEmission as FactoryHarnessEmissionT,
  type LearningCurateFeed as LearningCurateFeedT,
  type OracleRunObservation as OracleRunObservationT,
  type ProvenanceManifest as ProvenanceManifestT,
  type SessionCaptureBinding as SessionCaptureBindingT,
  type SessionCaptureVerdict as SessionCaptureVerdictT,
} from "@ancientvoid/contracts";
import {
  assertHookEgressLocked,
  emitFactoryHarnessBundle,
  type EmitFactoryHarnessBundleInput,
} from "../../../../../apps/hub/src/features/fabric/application/harness-hooks.ts";

/**
 * EPIC-P96 T96.13b / REPAIR-3: Factory-Harness schreibt Evidence-Dateien,
 * Hub liest sie (ADR-0143 Rollengrenze). Kein Hook-Egress.
 */

const FABRIC_EVIDENCE_PREFIX = ".factory/evidence/fabric/";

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

function digestOf(text: string): string {
  return `sha256:${createHash("sha256").update(text, "utf8").digest("hex")}`;
}

function resolveUnderRoot(projectRoot: string, relativePath: string): string | null {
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

function kindFileName(kind: FactoryHarnessEmissionT["kind"]): string {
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

function payloadForKind(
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

/**
 * Factory-seitige Emission: Bundle validieren, Dateien unter projectRoot schreiben.
 * Ruft assertHookEgressLocked (kein Cloud/Upload).
 */
export async function writeFactoryHarnessFiles(
  input: WriteFactoryHarnessFilesInput,
): Promise<WriteFactoryHarnessFilesResult> {
  const egress = assertHookEgressLocked({ attemptedChannels: [] });
  if (!egress.ok) {
    return {
      ok: false,
      verdict: {
        schemaVersion: 1,
        ok: false,
        code: "egress_blocked",
        detail: egress.detail,
        recoverySuggested: false,
        bindingId: null,
      },
    };
  }

  const emitInput: EmitFactoryHarnessBundleInput = {
    projectId: input.projectId,
    factoryId: input.factoryId,
    taskId: input.taskId,
    attemptId: input.attemptId,
    profile: input.profile,
    syncPolicy: input.syncPolicy,
    captureStatus: input.captureStatus,
    syncStatus: input.syncStatus,
    hasCheckpointBinding: input.hasCheckpointBinding,
    emittedAt: input.emittedAt,
  };
  if (input.sessionId !== undefined) emitInput.sessionId = input.sessionId;
  if (input.hasOracleObservation !== undefined) {
    emitInput.hasOracleObservation = input.hasOracleObservation;
  }
  if (input.hasLearningFeed !== undefined) emitInput.hasLearningFeed = input.hasLearningFeed;
  if (input.emissions !== undefined) emitInput.emissions = input.emissions;

  const emitted = emitFactoryHarnessBundle(emitInput);
  if (!emitted.ok) return { ok: false, verdict: emitted.verdict };

  const payloads: HarnessEmissionPayloads = {
    sessionCapture: SessionCaptureBinding.parse(input.sessionCapture),
    checkpointBinding: input.checkpointBinding
      ? CheckpointBinding.parse(input.checkpointBinding)
      : null,
    provenanceProposal: ProvenanceManifest.parse(input.provenanceProposal),
    oracleObservation: input.oracleObservation
      ? OracleRunObservation.parse(input.oracleObservation)
      : null,
    learningFeed: input.learningFeed ? LearningCurateFeed.parse(input.learningFeed) : null,
  };

  const written: string[] = [];
  const emissionsWithDigest: FactoryHarnessEmissionT[] = [];

  for (const emission of emitted.bundle.emissions) {
    const body = payloadForKind(emission.kind, payloads);
    if (body === null) {
      return {
        ok: false,
        verdict: {
          schemaVersion: 1,
          ok: false,
          code: "manifest_unqualified",
          detail: `Emission ${emission.kind} angekündigt, Payload fehlt`,
          recoverySuggested: true,
          bindingId: null,
        },
      };
    }
    const expectedName = kindFileName(emission.kind);
    if (!emission.relativePath.endsWith(`/${expectedName}`)) {
      return {
        ok: false,
        verdict: {
          schemaVersion: 1,
          ok: false,
          code: "manifest_unqualified",
          detail: `relativer Pfad muss auf ${expectedName} enden`,
          recoverySuggested: false,
          bindingId: null,
        },
      };
    }
    const abs = resolveUnderRoot(input.projectRoot, emission.relativePath);
    if (!abs) {
      return {
        ok: false,
        verdict: {
          schemaVersion: 1,
          ok: false,
          code: "egress_blocked",
          detail: "Pfad außerhalb .factory/evidence/fabric/ oder Traversal",
          recoverySuggested: false,
          bindingId: null,
        },
      };
    }
    const text = `${JSON.stringify(body, null, 2)}\n`;
    await mkdir(dirname(abs), { recursive: true });
    await writeFile(abs, text, "utf8");
    written.push(emission.relativePath);
    emissionsWithDigest.push({
      ...emission,
      digest: digestOf(text),
    });
  }

  const manifestPath = `${FABRIC_EVIDENCE_PREFIX}${input.attemptId}/bundle.json`;
  const manifestAbs = resolveUnderRoot(input.projectRoot, manifestPath);
  if (!manifestAbs) {
    return {
      ok: false,
      verdict: {
        schemaVersion: 1,
        ok: false,
        code: "egress_blocked",
        detail: "bundle.json-Pfad ungültig",
        recoverySuggested: false,
        bindingId: null,
      },
    };
  }
  const bundle = FactoryHarnessBundle.parse({
    ...emitted.bundle,
    emissions: emissionsWithDigest,
    detail: `Harness-Emission ${emissionsWithDigest.length} Dateien auf Disk`,
  });
  await writeFile(manifestAbs, `${JSON.stringify(bundle, null, 2)}\n`, "utf8");
  written.push(manifestPath);

  return {
    ok: true,
    bundle,
    verdict: emitted.verdict,
    written,
  };
}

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

/** Relativer Evidence-Stamm für Attempt (Factory + Hub). */
export function fabricEvidenceAttemptDir(attemptId: string): string {
  return `${FABRIC_EVIDENCE_PREFIX}${attemptId}`;
}
