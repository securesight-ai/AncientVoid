/**
 * EPIC-P96 T96.13b / P112 T112.55: Factory schreibt Harness-Evidence.
 */
import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import {
  CheckpointBinding,
  FactoryHarnessBundle,
  LearningCurateFeed,
  OracleRunObservation,
  ProvenanceManifest,
  SessionCaptureBinding,
  type FactoryHarnessEmission as FactoryHarnessEmissionT,
} from "@ancientvoid/contracts";
import {
  assertHookEgressLocked,
  emitFactoryHarnessBundle,
  type EmitFactoryHarnessBundleInput,
} from "../application/harness-hooks.ts";
import {
  FABRIC_EVIDENCE_PREFIX,
  digestOf,
  kindFileName,
  payloadForKind,
  resolveUnderRoot,
  type HarnessEmissionPayloads,
  type WriteFactoryHarnessFilesInput,
  type WriteFactoryHarnessFilesResult,
} from "./harness-emission-shared.ts";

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


