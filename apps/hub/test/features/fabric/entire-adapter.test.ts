import { describe, expect, it } from "vitest";
import {
  FABRIC_SCHEMA_VERSION,
  ProjectSpec,
  type ProvenanceManifest,
} from "@ancientvoid/contracts";
import {
  FabricEntireAdapter,
  provenanceValidationToReleaseCode,
  validateProvenanceManifest,
} from "../../../src/features/fabric/application/entire-adapter.ts";
import {
  buildCombinedCandidate,
} from "../../../src/features/fabric/application/integration-controller.ts";
import { evaluateReleaseGate } from "../../../src/features/fabric/domain/release-gate.ts";

const digest = (n = 1) => `sha256:${n.toString(16).padStart(64, "0")}`;
const sha = (n = 1) => n.toString(16).padStart(40, "0");

const expected = {
  repoId: "repo-001",
  projectId: "project-001",
  factoryId: "authentication",
  taskId: "task-auth-03",
  attemptId: "attempt-02",
  planRevision: 4,
  contractDigest: digest(3),
  baseSha: sha(1),
  candidateSha: sha(2),
  resolvedCheckpointIds: ["01ARZ3NDEKTSV4RRFFQ69G5FAV"],
};

function manifest(over: Partial<ProvenanceManifest> = {}): ProvenanceManifest {
  return {
    schemaVersion: FABRIC_SCHEMA_VERSION,
    repoId: expected.repoId,
    projectId: expected.projectId,
    factoryId: expected.factoryId,
    taskId: expected.taskId,
    attemptId: expected.attemptId,
    planRevision: expected.planRevision,
    contractDigest: expected.contractDigest,
    baseSha: expected.baseSha,
    candidateSha: expected.candidateSha,
    harness: { name: "opencode", version: "1.2.3" },
    entire: { version: "0.9.0", backend: "git-refs" },
    sessionIds: ["sess-a"],
    checkpointIds: ["01ARZ3NDEKTSV4RRFFQ69G5FAV"],
    captureStatus: "captured",
    syncStatus: "local",
    checkpointObjectRefs: ["refs/entire/checkpoints/01ARZ3NDEKTSV4RRFFQ69G5FAV"],
    handoverDigest: null,
    parentAttemptIds: [],
    evidenceRefs: [],
    ...over,
  };
}

const project = (over: Record<string, unknown> = {}) =>
  ProjectSpec.parse({
    schemaVersion: FABRIC_SCHEMA_VERSION,
    id: "project-001",
    rootIntent: "auth",
    requirements: ["REQ-A-001"],
    acceptanceCriteria: ["AC-P96-1"],
    target: { repo: "/r", baseSha: sha(1), targetRef: "main" },
    budget: {
      maxActiveAgents: 2,
      maxRepairAttempts: 1,
      maxReplans: 1,
      maxRuntimeMinutes: 60,
    },
    policyRef: "p",
    acceptanceProfile: "a",
    promotion: "auto",
    provenanceProfile: "required",
    syncPolicy: "local-only",
    ...over,
  });

const candidate = () => {
  const built = buildCombinedCandidate({
    projectId: "project-001",
    baseSha: sha(1),
    combinedSha: sha(2),
    planRevision: 4,
    constituents: [
      {
        taskId: "task-auth-03",
        factoryId: "authentication",
        candidateSha: sha(2),
        ownership: { write: ["src/**"], read: ["**"], resources: [] },
      },
    ],
    at: "2026-12-02T03:00:00.000Z",
    id: "cand-prov-01",
  });
  if (!built.ok) throw new Error(built.detail);
  return built.candidate;
};

describe("EPIC-P96 T96.13a FabricEntireAdapter", () => {
  it("probe: ohne Runner → unavailable (air-gapped)", async () => {
    const adapter = new FabricEntireAdapter();
    const probe = await adapter.probe({ harness: "opencode" });
    expect(probe.capability).toBe("unavailable");
    expect(probe.adapterStatus).toBe("unavailable");
    expect(adapter.adapterStatus).toBe("unavailable");
  });

  it("probe: unsupported Harness explizit", async () => {
    const adapter = new FabricEntireAdapter({
      run: async () => ({ ok: true, stdout: JSON.stringify({ version: "0.9.0" }) }),
    });
    const probe = await adapter.probe({ harness: "unknown-harness" });
    expect(probe.capability).toBe("unsupported");
    expect(probe.adapterStatus).toBe("unavailable");
  });

  it("probe/prepare/observe/resolve/syncApproved/restore/cleanup Happy-Path", async () => {
    const adapter = new FabricEntireAdapter({
      run: async () => ({ ok: true, stdout: JSON.stringify({ version: "0.9.0", backend: "git-refs" }) }),
      privateSyncAuthorized: true,
      authorizedPrivateRemotes: ["ssh://git@nas.local/entire-backup.git"],
      pinnedEntireVersion: "0.9.0",
    });
    const probe = await adapter.probe({ harness: "opencode" });
    expect(probe.adapterStatus).toBe("ready");

    const prepared = adapter.prepare({ profile: "required", probe });
    expect(prepared.prepared).toBe(true);
    expect(prepared.captureStatus).toBe("pending");

    const observed = adapter.observe({
      probe,
      sessionIds: ["sess-a"],
      checkpointIds: ["01ARZ3NDEKTSV4RRFFQ69G5FAV"],
      expectsCapture: true,
    });
    expect(observed.captureStatus).toBe("captured");

    const resolved = adapter.resolve({
      checkpointIds: ["01ARZ3NDEKTSV4RRFFQ69G5FAV"],
      knownCheckpointIds: ["01ARZ3NDEKTSV4RRFFQ69G5FAV"],
    });
    expect(resolved.ok).toBe(true);
    expect(resolved.checkpointObjectRefs).toHaveLength(1);

    const deniedLocal = adapter.syncApproved({
      syncPolicy: "local-only",
      remote: "ssh://git@nas.local/entire-backup.git",
    });
    expect(deniedLocal.approved).toBe(false);
    expect(deniedLocal.syncStatus).toBe("local");

    const sync = adapter.syncApproved({
      syncPolicy: "private-required",
      remote: "ssh://git@nas.local/entire-backup.git",
    });
    expect(sync.approved).toBe(true);
    expect(sync.syncStatus).toBe("verified-remote");

    const cloudDenied = adapter.syncApproved({
      syncPolicy: "private-required",
      remote: "https://github.com/acme/secrets.git",
    });
    expect(cloudDenied.approved).toBe(false);

    const quarantine = adapter.syncApproved({
      syncPolicy: "private-required",
      quarantined: true,
      remote: "ssh://git@nas.local/entire-backup.git",
    });
    expect(quarantine.approved).toBe(false);
    expect(quarantine.syncStatus).toBe("quarantined");

    expect(adapter.restoreContext({ leaseValid: true, shaAllowed: true }).restored).toBe(true);
    expect(adapter.restoreContext({ leaseValid: false, shaAllowed: true }).restored).toBe(false);
    expect(adapter.cleanup({ durableConfirmed: true }).cleaned).toBe(true);
    expect(adapter.cleanup({ durableConfirmed: false }).cleaned).toBe(false);
  });

  it("required + Probe unavailable → prepare fail; best-effort transparent", async () => {
    const adapter = new FabricEntireAdapter();
    const probe = await adapter.probe();
    expect(adapter.prepare({ profile: "required", probe }).prepared).toBe(false);
    const be = adapter.prepare({ profile: "best-effort", probe });
    expect(be.prepared).toBe(false);
    expect(be.captureStatus).toBe("unavailable");
  });
});

describe("EPIC-P96 T96.13a validateProvenanceManifest (Q24 / AC-P96-12/13)", () => {
  it("gültiges captured Manifest → ok", () => {
    const v = validateProvenanceManifest({
      proposed: manifest(),
      expected,
      profile: "required",
      syncPolicy: "local-only",
    });
    expect(v.ok).toBe(true);
    expect(v.provenancePresent).toBe(true);
    expect(v.code).toBe("ok");
  });

  it("forged IDs / stale revision / stale contract / stale sha abgewiesen", () => {
    expect(
      validateProvenanceManifest({
        proposed: manifest({ projectId: "project-evil" }),
        expected,
        profile: "required",
        syncPolicy: "local-only",
      }).code,
    ).toBe("forged_ids");

    expect(
      validateProvenanceManifest({
        proposed: manifest({ planRevision: 99 }),
        expected,
        profile: "required",
        syncPolicy: "local-only",
      }).code,
    ).toBe("stale_revision");

    expect(
      validateProvenanceManifest({
        proposed: manifest({ contractDigest: digest(9) }),
        expected,
        profile: "required",
        syncPolicy: "local-only",
      }).code,
    ).toBe("stale_contract");

    expect(
      validateProvenanceManifest({
        proposed: manifest({ baseSha: sha(9) }),
        expected,
        profile: "required",
        syncPolicy: "local-only",
      }).code,
    ).toBe("stale_sha");
  });

  it("captured ohne auflösbaren Checkpoint → checkpoint_missing + recovery", () => {
    const v = validateProvenanceManifest({
      proposed: manifest(),
      expected: { ...expected, resolvedCheckpointIds: [] },
      profile: "required",
      syncPolicy: "local-only",
    });
    expect(v.code).toBe("checkpoint_missing");
    expect(v.recoverySuggested).toBe(true);
    expect(v.ok).toBe(false);
  });

  it("required + unavailable → capture_required_missing; best-effort transparent present", () => {
    const required = validateProvenanceManifest({
      proposed: manifest({ captureStatus: "unavailable", checkpointIds: [], syncStatus: "not-required" }),
      expected: { ...expected, resolvedCheckpointIds: [] },
      profile: "required",
      syncPolicy: "local-only",
    });
    expect(required.code).toBe("capture_required_missing");
    expect(required.recoverySuggested).toBe(true);

    const best = validateProvenanceManifest({
      proposed: manifest({ captureStatus: "unavailable", checkpointIds: [], syncStatus: "not-required" }),
      expected: { ...expected, resolvedCheckpointIds: [] },
      profile: "best-effort",
      syncPolicy: "local-only",
    });
    expect(best.ok).toBe(true);
    expect(best.provenancePresent).toBe(true);
    expect(best.detail).toContain("transparent");
  });

  it("kein stiller Profil-Downgrade", () => {
    const v = validateProvenanceManifest({
      proposed: manifest(),
      expected,
      profile: "required",
      syncPolicy: "local-only",
      profileOverride: "best-effort",
    });
    expect(v.code).toBe("profile_downgrade");
    expect(v.ok).toBe(false);
  });

  it("quarantine und local-only vs verified-remote", () => {
    expect(
      validateProvenanceManifest({
        proposed: manifest({ syncStatus: "quarantined" }),
        expected,
        profile: "required",
        syncPolicy: "local-only",
      }).code,
    ).toBe("quarantined");

    expect(
      validateProvenanceManifest({
        proposed: manifest({ syncStatus: "verified-remote" }),
        expected,
        profile: "required",
        syncPolicy: "local-only",
      }).code,
    ).toBe("sync_policy_violation");
  });

  it("private-required ohne verified-remote blockiert", () => {
    const v = validateProvenanceManifest({
      proposed: manifest({ syncStatus: "local" }),
      expected,
      profile: "required",
      syncPolicy: "private-required",
    });
    expect(v.code).toBe("sync_policy_violation");
  });

  it("Session-Vermischung (fehlende erwartete Session) → forged_ids", () => {
    const v = validateProvenanceManifest({
      proposed: manifest({ sessionIds: ["other"] }),
      expected: { ...expected, sessionIds: ["sess-a"] },
      profile: "required",
      syncPolicy: "local-only",
    });
    expect(v.code).toBe("forged_ids");
  });

  it("Release-Gate konsumiert ProvenanceValidation (forged / quarantine / sync)", () => {
    const forged = validateProvenanceManifest({
      proposed: manifest({ attemptId: "attempt-evil" }),
      expected,
      profile: "required",
      syncPolicy: "local-only",
    });
    const gate = evaluateReleaseGate({
      project: project(),
      candidate: candidate(),
      evidence: [],
      observedTargetSha: sha(1),
      actor: { role: "integration", capabilities: ["integration.merge"] },
      provenanceValidation: forged,
    });
    expect(gate.code).toBe("provenance_forged");
    expect(provenanceValidationToReleaseCode("forged_ids")).toBe("provenance_forged");
    expect(provenanceValidationToReleaseCode("stale_sha")).toBe("provenance_stale");

    const okManifest = validateProvenanceManifest({
      proposed: manifest({ syncStatus: "verified-remote" }),
      expected,
      profile: "required",
      syncPolicy: "private-required",
    });
    expect(okManifest.ok).toBe(true);

    const syncBlock = evaluateReleaseGate({
      project: project({ syncPolicy: "private-required" }),
      candidate: candidate(),
      evidence: [],
      observedTargetSha: sha(1),
      actor: { role: "integration", capabilities: ["integration.merge"] },
      provenancePresent: true,
      syncStatus: "local",
    });
    expect(syncBlock.code).toBe("sync_policy_violation");
  });
});
