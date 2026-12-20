import { appendFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { FABRIC_SCHEMA_VERSION, FactoryContract, RootProjectGrant } from "@ancientvoid/contracts";
import { bindControl, restoreAdmission, restoreMergeQueue } from "../../../src/features/fabric/application/control-binding.ts";
import { FabricAdmission } from "../../../src/features/fabric/domain/admission.ts";
import { FabricMergeQueue } from "../../../src/features/fabric/domain/merge-queue.ts";
import { FabricControlFileStore } from "../../../src/features/fabric/infrastructure/control-store.ts";

/** EPIC-P96 T96.16 / AC-P96-7: Grants, Budget, Merge-Queue und Capture-Status überstehen den Hub-Neustart. */
const at = "2026-12-20T10:00:00.000Z";
const sha = (n: number) => n.toString(16).padStart(40, "0");
const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

const root = () =>
  RootProjectGrant.parse({
    schemaVersion: FABRIC_SCHEMA_VERSION,
    id: "grant-root-001",
    projectId: "project-001",
    role: "root",
    capabilities: ["task.execute", "task.read", "workspace.write", "integration.merge", "verification.run"],
    ownership: { write: ["**"], read: ["**"], resources: [] },
    budget: { maxActiveAgents: 4, maxRepairAttempts: 6, maxReplans: 2, maxRuntimeMinutes: 100, completionReserveMinutes: 20 },
    target: { repo: "/srv/repos/demo", targetRef: "main", baseSha: sha(1) },
    policyRef: "project-policy-v1",
    issuedAt: at,
    revokedAt: null,
  });

const contract = () =>
  FactoryContract.parse({
    schemaVersion: FABRIC_SCHEMA_VERSION,
    id: "factory-auth-01",
    blueprint: "backend",
    projectId: "project-001",
    revision: 1,
    objective: "Auth",
    requirements: ["REQ-AUTH-001"],
    ownership: { write: ["src/auth/**"], read: ["contracts/**"], resources: [] },
    dependencies: [],
    deliverables: ["implementation"],
    verification: { required: ["unit-tests"] },
    budget: { maxActiveAgents: 2, maxRepairAttempts: 3, maxReplans: 1, maxRuntimeMinutes: 70, completionReserveMinutes: 0 },
    policyRef: "project-policy-v1",
  });

const admit = (a: FabricAdmission, grantId: string) =>
  a.admitChild({
    root: root(),
    contract: contract(),
    role: "builder",
    grantId,
    issuedAt: at,
    fabricEnabled: true,
    projectAllowed: true,
    requestedCapabilities: ["task.read", "task.execute", "workspace.write"],
  });

function setup() {
  const dir = mkdtempSync(join(tmpdir(), "fabric-control-"));
  dirs.push(dir);
  return new FabricControlFileStore(dir);
}

describe("T96.16: Steuerzustand über den Neustart", () => {
  it("Budget bleibt gebucht: nach dem Neustart gibt der Broker es nicht doppelt aus", () => {
    const store = setup();
    const admission = new FabricAdmission(root());
    bindControl({ control: store, projectId: "project-001", now: () => at }, { admission });
    expect(admit(admission, "grant-child-a").ok).toBe(true);
    const before = admission.ledger.remainingSpendable().maxRuntimeMinutes;

    const restored = restoreAdmission(store.reopen(), "project-001")!;
    expect(restored.child("grant-child-a")?.revokedAt).toBeNull();
    expect(restored.ledger.remainingSpendable().maxRuntimeMinutes).toBe(before);
    // Dieselbe Grant-ID noch einmal: abgelehnt, nicht ein zweites Mal gebucht.
    expect(admit(restored, "grant-child-a")).toMatchObject({ ok: false });
  });

  it("ein Widerruf überlebt den Neustart und gibt das Budget frei", () => {
    const store = setup();
    const admission = new FabricAdmission(root());
    bindControl({ control: store, projectId: "project-001", now: () => at }, { admission });
    admit(admission, "grant-child-a");
    admission.revoke("grant-child-a", at);

    const restored = restoreAdmission(store.reopen(), "project-001")!;
    expect(restored.mayAct("grant-child-a", true)).toEqual({ ok: false, reason: "Child-Grant widerrufen" });
    expect(restored.ledger.reservation("grant-child-a")).toBeUndefined();
  });

  it("Merge-Queue: ein gemergter Eintrag wird nach dem Neustart nicht erneut gemergt", () => {
    const store = setup();
    const queue = new FabricMergeQueue();
    bindControl({ control: store, projectId: "project-001", now: () => at }, { queue });
    const first = queue.enqueue({ projectId: "project-001", candidateId: "c1", expectedBaseSha: sha(1), candidateSha: sha(2), idempotencyKey: "k1", at });
    if (!first.ok) throw new Error("enqueue");
    expect(queue.attemptCas({ entryId: first.entry.id, observedTipSha: sha(1), finalSha: sha(3), at }).ok).toBe(true);

    const after = new FabricMergeQueue();
    restoreMergeQueue(store.reopen(), "project-001", after);
    expect(after.enqueue({ projectId: "project-001", candidateId: "c1", expectedBaseSha: sha(1), candidateSha: sha(2), idempotencyKey: "k1", at })).toMatchObject({ ok: true, created: false });
    expect(after.attemptCas({ entryId: first.entry.id, observedTipSha: sha(1), finalSha: sha(3), at })).toMatchObject({ ok: false, reason: "already_merged" });
  });

  it("Evidence und Capture-Status liegen im Store; ein halb geschriebener Schluss wird getrimmt", () => {
    const store = setup();
    store.update("project-001", { capture: { captureStatus: "captured", syncStatus: "verified-remote" } }, at);
    appendFileSync(join(store.root, "project-001", "control.jsonl"), '{"seq":9,"at":"x","sta');
    expect(store.reopen().load("project-001").capture).toEqual({ captureStatus: "captured", syncStatus: "verified-remote" });
  });

  it("scheitert das Schreiben, wird die Zulassung zurückgenommen (kein Grant ohne Journal)", () => {
    const admission = new FabricAdmission(root());
    admission.setPersist(() => {
      throw new Error("Platte voll");
    });
    expect(() => admit(admission, "grant-child-a")).toThrow("Platte voll");
    expect(admission.child("grant-child-a")).toBeUndefined();
    expect(admission.ledger.reservation("grant-child-a")).toBeUndefined();
  });
});
