import {
  CheckpointBinding,
  FABRIC_CANDIDATE_HARNESSES,
  FABRIC_SCHEMA_VERSION,
  FactoryHarnessBundle,
  FactoryHarnessEmission,
  HookEgressVerdict,
  HubHarnessManifest,
  QualifiedHarnessAdapter,
  SessionCaptureBinding,
  SessionCaptureVerdict,
  type CheckpointBinding as CheckpointBindingT,
  type FactoryHarnessBundle as FactoryHarnessBundleT,
  type FactoryHarnessEmission as FactoryHarnessEmissionT,
  type FabricProvenanceProfile,
  type FabricSyncPolicy,
  type HookEgressChannel,
  type HookEgressVerdict as HookEgressVerdictT,
  type HubHarnessManifest as HubHarnessManifestT,
  type QualifiedHarnessAdapter as QualifiedHarnessAdapterT,
  type SessionCaptureBinding as SessionCaptureBindingT,
  type SessionCaptureVerdict as SessionCaptureVerdictT,
  type CaptureStatus,
  type SyncStatus,
} from "@ancientvoid/contracts";

/**
 * EPIC-P96 T96.13b: Factory-/Harness-Hooks.
 * Session-Capture, Checkpoint-Zuordnung, Egress-Sperre, Hub-Manifest
 * (AC-P96-12/13, PM96-9 / Q24/Q25). Kein Entire-Server, kein Hook-Egress.
 */

export const QUALIFIED_HARNESS_CANDIDATES = new Set<string>(FABRIC_CANDIDATE_HARNESSES);

export interface BindSessionCaptureInput {
  bindingId?: string;
  projectId: string;
  factoryId: string;
  taskId: string;
  attemptId: string;
  sessionId: string;
  harness: string;
  workspaceId: string;
  leaseId: string;
  fencingToken: string;
  capturedAt: string;
  /** Bestehende Bindings derselben Projektlaufzeit (Parallele Worker). */
  existing?: readonly SessionCaptureBindingT[];
  /** Aktuell gültiger Lease/Fencing für diesen Attempt. */
  expectedLeaseId: string;
  expectedFencingToken: string;
}

export interface BindCheckpointInput {
  bindingId?: string;
  projectId: string;
  taskId: string;
  attemptId: string;
  sessionId: string;
  checkpointId: string;
  checkpointObjectRef?: string | null;
  candidateSha?: string | null;
  resolved: boolean;
  boundAt: string;
  /** Session muss zu einem Capture-Binding dieses Attempts gehören. */
  sessionBindings: readonly SessionCaptureBindingT[];
  existingCheckpoints?: readonly CheckpointBindingT[];
}

export interface HookEgressCheckInput {
  /** true wenn Hook Netzwerk/Cloud/Upload anstoßen würde. */
  attemptedChannels: readonly HookEgressChannel[];
  /** Quarantäne nach Secret-/PII-Fund. */
  quarantined?: boolean;
}

export interface QualifyHarnessInput {
  harness: string;
  capability: QualifiedHarnessAdapterT["capability"];
  adapterVersion: string;
  entireVersion: string;
  backend?: string | null;
  headlessOk: boolean;
  worktreeOk: boolean;
  captureOk: boolean;
  qualifiedAt: string;
  matrixReportId?: string | null;
}

export interface BuildHubHarnessManifestInput {
  id?: string;
  projectId?: string | null;
  entireVersion: string;
  backend?: string | null;
  updatedAt: string;
  candidates: readonly QualifyHarnessInput[];
  detail?: string;
}

export interface EmitFactoryHarnessBundleInput {
  projectId: string;
  factoryId: string;
  taskId: string;
  attemptId: string;
  profile: FabricProvenanceProfile;
  syncPolicy: FabricSyncPolicy;
  captureStatus: CaptureStatus;
  syncStatus: SyncStatus;
  sessionId?: string | null;
  hasCheckpointBinding: boolean;
  /** Oracle-Observation vorhanden (T96.7 Wiring). */
  hasOracleObservation?: boolean;
  /** Learning-Feed vorhanden (T96.10b Wiring). */
  hasLearningFeed?: boolean;
  emittedAt: string;
  emissions?: readonly FactoryHarnessEmissionT[];
}

function verdict(partial: {
  ok: boolean;
  code: SessionCaptureVerdictT["code"];
  detail: string;
  recoverySuggested?: boolean;
  bindingId?: string | null;
}): SessionCaptureVerdictT {
  return SessionCaptureVerdict.parse({
    schemaVersion: FABRIC_SCHEMA_VERSION,
    recoverySuggested: false,
    bindingId: null,
    ...partial,
  });
}

function slugId(prefix: string, key: string): string {
  const slug = key
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return `${prefix}-${slug || "x"}`;
}

/** Session dem Attempt zuordnen; parallele Worker vermischen nichts (AC-P96-12). */
export function bindSessionCapture(
  input: BindSessionCaptureInput,
):
  | { ok: true; binding: SessionCaptureBindingT; verdict: SessionCaptureVerdictT }
  | { ok: false; verdict: SessionCaptureVerdictT } {
  if (!QUALIFIED_HARNESS_CANDIDATES.has(input.harness)) {
    return {
      ok: false,
      verdict: verdict({
        ok: false,
        code: "unqualified_harness",
        detail: `Harness ${input.harness} nicht in Kandidatenliste`,
      }),
    };
  }

  if (
    input.leaseId !== input.expectedLeaseId ||
    input.fencingToken !== input.expectedFencingToken
  ) {
    return {
      ok: false,
      verdict: verdict({
        ok: false,
        code: input.leaseId !== input.expectedLeaseId ? "lease_mismatch" : "fencing_stale",
        detail: "Lease/Fencing passt nicht zum Attempt — Capture abgewiesen",
      }),
    };
  }

  const existing = input.existing ?? [];
  for (const other of existing) {
    if (other.sessionId === input.sessionId && other.attemptId !== input.attemptId) {
      return {
        ok: false,
        verdict: verdict({
          ok: false,
          code: "session_conflict",
          detail: `Session ${input.sessionId} schon Attempt ${other.attemptId} zugeordnet`,
        }),
      };
    }
    if (
      other.attemptId === input.attemptId &&
      other.sessionId !== input.sessionId &&
      other.workspaceId === input.workspaceId
    ) {
      return {
        ok: false,
        verdict: verdict({
          ok: false,
          code: "attempt_mismatch",
          detail: `Attempt ${input.attemptId} hat bereits Session ${other.sessionId}`,
        }),
      };
    }
    if (
      other.workspaceId === input.workspaceId &&
      other.attemptId !== input.attemptId
    ) {
      return {
        ok: false,
        verdict: verdict({
          ok: false,
          code: "workspace_conflict",
          detail: `Workspace ${input.workspaceId} von Attempt ${other.attemptId} belegt`,
        }),
      };
    }
  }

  const binding = SessionCaptureBinding.parse({
    schemaVersion: FABRIC_SCHEMA_VERSION,
    bindingId: input.bindingId ?? slugId("scb", `${input.attemptId}-${input.sessionId}`),
    projectId: input.projectId,
    factoryId: input.factoryId,
    taskId: input.taskId,
    attemptId: input.attemptId,
    sessionId: input.sessionId,
    harness: input.harness,
    workspaceId: input.workspaceId,
    leaseId: input.leaseId,
    fencingToken: input.fencingToken,
    capturedAt: input.capturedAt,
  });

  return {
    ok: true,
    binding,
    verdict: verdict({
      ok: true,
      code: "ok",
      detail: "Session-Capture gebunden",
      bindingId: binding.bindingId,
    }),
  };
}

/** Checkpoint nur an Session des gleichen Attempts (kein Cross-Worker). */
export function bindCheckpoint(
  input: BindCheckpointInput,
):
  | { ok: true; binding: CheckpointBindingT; verdict: SessionCaptureVerdictT }
  | { ok: false; verdict: SessionCaptureVerdictT } {
  const sessionOk = input.sessionBindings.some(
    (b) =>
      b.sessionId === input.sessionId &&
      b.attemptId === input.attemptId &&
      b.taskId === input.taskId &&
      b.projectId === input.projectId,
  );
  if (!sessionOk) {
    return {
      ok: false,
      verdict: verdict({
        ok: false,
        code: "checkpoint_foreign_session",
        detail: "Checkpoint-Session gehört nicht zu diesem Attempt (Q24)",
      }),
    };
  }

  if (!input.resolved) {
    return {
      ok: false,
      verdict: verdict({
        ok: false,
        code: "checkpoint_unresolved",
        detail: "Checkpoint nicht aufgelöst — Trailer allein reicht nicht",
      }),
    };
  }

  for (const other of input.existingCheckpoints ?? []) {
    if (
      other.checkpointId === input.checkpointId &&
      (other.attemptId !== input.attemptId || other.sessionId !== input.sessionId)
    ) {
      return {
        ok: false,
        verdict: verdict({
          ok: false,
          code: "session_conflict",
          detail: `Checkpoint ${input.checkpointId} schon Attempt ${other.attemptId} zugeordnet`,
        }),
      };
    }
  }

  const binding = CheckpointBinding.parse({
    schemaVersion: FABRIC_SCHEMA_VERSION,
    bindingId:
      input.bindingId ?? slugId("ckb", `${input.attemptId}-${input.checkpointId}`),
    projectId: input.projectId,
    taskId: input.taskId,
    attemptId: input.attemptId,
    sessionId: input.sessionId,
    checkpointId: input.checkpointId,
    checkpointObjectRef: input.checkpointObjectRef ?? null,
    candidateSha: input.candidateSha ?? null,
    resolved: true,
    boundAt: input.boundAt,
  });

  return {
    ok: true,
    binding,
    verdict: verdict({
      ok: true,
      code: "ok",
      detail: "Checkpoint gebunden",
      bindingId: binding.bindingId,
    }),
  };
}

/**
 * Hook-Egress technisch sperren (Konzept §11.7 / PM96-9).
 * Erlaubte Kanäle: keine — local-only Capture darf nicht syncen.
 */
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
      verdict: verdict({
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
      verdict: verdict({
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
    verdict: verdict({
      ok: true,
      code: "ok",
      detail: bundle.detail,
    }),
  };
}
