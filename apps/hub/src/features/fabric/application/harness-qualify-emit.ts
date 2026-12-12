/**
 * EPIC-P96 T96.13b / P112 T112.54: Egress-Sperre, Qualifikation, Emission.
 */
import {
  FABRIC_SCHEMA_VERSION,
  FactoryHarnessBundle,
  FactoryHarnessEmission,
  HookEgressVerdict,
  HubHarnessManifest,
  QualifiedHarnessAdapter,
  type FactoryHarnessBundle as FactoryHarnessBundleT,
  type FactoryHarnessEmission as FactoryHarnessEmissionT,
  type HookEgressVerdict as HookEgressVerdictT,
  type HubHarnessManifest as HubHarnessManifestT,
  type QualifiedHarnessAdapter as QualifiedHarnessAdapterT,
  type SessionCaptureVerdict as SessionCaptureVerdictT,
} from "@ancientvoid/contracts";
import { sessionCaptureVerdict } from "./harness-session-bind.ts";
import {
  QUALIFIED_HARNESS_CANDIDATES,
  type BuildHubHarnessManifestInput,
  type EmitFactoryHarnessBundleInput,
  type HookEgressCheckInput,
  type QualifyHarnessInput,
} from "./harness-hooks-types.ts";

export function assertHookEgressLocked(
  input: HookEgressCheckInput,
): HookEgressVerdictT {
  if (input.quarantined) {
    return HookEgressVerdict.parse({
      schemaVersion: FABRIC_SCHEMA_VERSION,
      ok: false,
      code: "quarantine_required",
      channel: null,
      detail: "Quarantäne — Sync/Egress nie umgehen (AC-P96-13 / Q25)",
    });
  }
  if (input.attemptedChannels.length > 0) {
    const channel = input.attemptedChannels[0]!;
    return HookEgressVerdict.parse({
      schemaVersion: FABRIC_SCHEMA_VERSION,
      ok: false,
      code: "egress_blocked",
      channel,
      detail: `Hook-Egress ${channel} gesperrt (kein Cloud/Telemetrie/Mirror)`,
    });
  }
  return HookEgressVerdict.parse({
    schemaVersion: FABRIC_SCHEMA_VERSION,
    ok: true,
    code: "ok",
    channel: null,
    detail: "Hook-Egress gesperrt — nur lokal",
  });
}

/** Qualifikation: nur supported + captureOk + Kandidat → Manifest. */
export function qualifyHarnessAdapter(
  input: QualifyHarnessInput,
):
  | { ok: true; adapter: QualifiedHarnessAdapterT }
  | { ok: false; code: "manifest_unqualified" | "unqualified_harness"; detail: string } {
  if (!QUALIFIED_HARNESS_CANDIDATES.has(input.harness)) {
    return {
      ok: false,
      code: "unqualified_harness",
      detail: `Harness ${input.harness} nicht in Kandidatenliste`,
    };
  }
  if (input.capability !== "supported" || !input.captureOk) {
    return {
      ok: false,
      code: "manifest_unqualified",
      detail: `Harness ${input.harness} nicht qualifiziert (capability=${input.capability}, captureOk=${input.captureOk})`,
    };
  }
  return {
    ok: true,
    adapter: QualifiedHarnessAdapter.parse({
      schemaVersion: FABRIC_SCHEMA_VERSION,
      harness: input.harness,
      capability: input.capability,
      adapterVersion: input.adapterVersion,
      entireVersion: input.entireVersion,
      backend: input.backend ?? null,
      headlessOk: input.headlessOk,
      worktreeOk: input.worktreeOk,
      captureOk: true,
      qualifiedAt: input.qualifiedAt,
      matrixReportId: input.matrixReportId ?? null,
    }),
  };
}

/** Hub-Manifest nur mit qualifizierten Adaptern (keine stillen Unsupported). */
export function buildHubHarnessManifest(
  input: BuildHubHarnessManifestInput,
): HubHarnessManifestT {
  const adapters: QualifiedHarnessAdapterT[] = [];
  for (const candidate of input.candidates) {
    const q = qualifyHarnessAdapter(candidate);
    if (q.ok) adapters.push(q.adapter);
  }
  return HubHarnessManifest.parse({
    schemaVersion: FABRIC_SCHEMA_VERSION,
    id: input.id ?? "hub-harness-manifest",
    projectId: input.projectId ?? null,
    entireVersion: input.entireVersion,
    backend: input.backend ?? null,
    adapters,
    updatedAt: input.updatedAt,
    detail:
      input.detail ??
      `T96.13b Hub-Manifest: ${adapters.length}/${input.candidates.length} qualifiziert`,
  });
}

function defaultEmissions(input: EmitFactoryHarnessBundleInput): FactoryHarnessEmissionT[] {
  const at = input.emittedAt;
  const sid = input.sessionId ?? null;
  const base = `.factory/evidence/fabric/${input.attemptId}`;
  const out: FactoryHarnessEmissionT[] = [
    FactoryHarnessEmission.parse({
      schemaVersion: FABRIC_SCHEMA_VERSION,
      kind: "session_capture",
      relativePath: `${base}/session-capture.json`,
      digest: null,
      attemptId: input.attemptId,
      sessionId: sid,
      emittedAt: at,
    }),
    FactoryHarnessEmission.parse({
      schemaVersion: FABRIC_SCHEMA_VERSION,
      kind: "provenance_proposal",
      relativePath: `${base}/provenance-proposal.json`,
      digest: null,
      attemptId: input.attemptId,
      sessionId: sid,
      emittedAt: at,
    }),
  ];
  if (input.hasCheckpointBinding) {
    out.push(
      FactoryHarnessEmission.parse({
        schemaVersion: FABRIC_SCHEMA_VERSION,
        kind: "checkpoint_binding",
        relativePath: `${base}/checkpoint-binding.json`,
        digest: null,
        attemptId: input.attemptId,
        sessionId: sid,
        emittedAt: at,
      }),
    );
  }
  if (input.hasOracleObservation) {
    out.push(
      FactoryHarnessEmission.parse({
        schemaVersion: FABRIC_SCHEMA_VERSION,
        kind: "oracle_observation",
        relativePath: `${base}/oracle-observation.json`,
        digest: null,
        attemptId: input.attemptId,
        sessionId: sid,
        emittedAt: at,
      }),
    );
  }
  if (input.hasLearningFeed) {
    out.push(
      FactoryHarnessEmission.parse({
        schemaVersion: FABRIC_SCHEMA_VERSION,
        kind: "learning_feed",
        relativePath: `${base}/learning-feed.json`,
        digest: null,
        attemptId: input.attemptId,
        sessionId: sid,
        emittedAt: at,
      }),
    );
  }
  return out;
}

/**
 * Factory-Harness-Bundle: Capture (+ optional Evidence/Learning) emittieren.
 * required + fehlendes Capture → recoverySuggested (Q25).
 */
export function emitFactoryHarnessBundle(
  input: EmitFactoryHarnessBundleInput,
):
  | { ok: true; bundle: FactoryHarnessBundleT; verdict: SessionCaptureVerdictT }
  | { ok: false; verdict: SessionCaptureVerdictT } {
  const missingCapture =
    input.profile === "required" &&
    input.captureStatus !== "captured" &&
    input.captureStatus !== "not-applicable";

  if (missingCapture) {
    return {
      ok: false,
      verdict: sessionCaptureVerdict({
        ok: false,
        code: "capture_required_missing",
        detail: "Required-Capture fehlt — bounded Recovery oder Block (Q25)",
        recoverySuggested: true,
      }),
    };
  }

  if (input.profile === "required" && !input.hasCheckpointBinding && input.captureStatus === "captured") {
    return {
      ok: false,
      verdict: sessionCaptureVerdict({
        ok: false,
        code: "checkpoint_unresolved",
        detail: "captured ohne Checkpoint-Binding — Manifest unvollständig",
        recoverySuggested: true,
      }),
    };
  }

  const emissions = input.emissions ?? defaultEmissions(input);
  const bundle = FactoryHarnessBundle.parse({
    schemaVersion: FABRIC_SCHEMA_VERSION,
    projectId: input.projectId,
    factoryId: input.factoryId,
    taskId: input.taskId,
    attemptId: input.attemptId,
    profile: input.profile,
    syncPolicy: input.syncPolicy,
    captureStatus: input.captureStatus,
    syncStatus: input.syncStatus,
    emissions,
    recoverySuggested: false,
    detail: `Harness-Emission ${emissions.length} Dateien (Capture/Evidence/Learning)`,
  });

  return {
    ok: true,
    bundle,
    verdict: sessionCaptureVerdict({
      ok: true,
      code: "ok",
      detail: bundle.detail,
    }),
  };
}

