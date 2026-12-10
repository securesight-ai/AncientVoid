import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  FABRIC_SCHEMA_VERSION,
  FactoryContract,
  ProjectSpec,
  TaskSpec,
} from "@ancientvoid/contracts";
import {
  hasCycle,
  taskDependencyGraph,
} from "../../../src/features/fabric/domain/dag.ts";
import {
  createFabricProjectRecord,
  FabricProjectRuntime,
} from "../../../src/features/fabric/domain/project-runtime.ts";
import { reconcileFabricProject } from "../../../src/features/fabric/domain/reconciler.ts";
import { FabricProjectStore } from "../../../src/features/fabric/infrastructure/store.ts";

const sha = (n = 1) => n.toString(16).padStart(40, "0");
const at = (sec = 0) => new Date(Date.UTC(2026, 11, 2, 2, 0, sec)).toISOString();

const budget = {
  maxActiveAgents: 2,
  maxRepairAttempts: 3,
  maxReplans: 2,
  maxRuntimeMinutes: 120,
  completionReserveMinutes: 10,
};

function projectSpec() {
  return ProjectSpec.parse({
    schemaVersion: FABRIC_SCHEMA_VERSION,
    id: "project-demo",
    rootIntent: "Multi-package demo",
    requirements: ["REQ-A-001", "REQ-B-001"],
    target: { repo: "/tmp/demo", baseSha: sha(1), targetRef: "main" },
    budget,
    policyRef: "p96-v1",
    acceptanceProfile: "default",
  });
}

function factory(id: string, deps: string[], req: string) {
  return FactoryContract.parse({
    schemaVersion: FABRIC_SCHEMA_VERSION,
    id,
    blueprint: "general-purpose",
    projectId: "project-demo",
    revision: 1,
    objective: `Factory ${id}`,
    requirements: [req],
    ownership: { write: ["src/**"], read: ["**"], resources: [] },
    dependencies: deps,
    deliverables: ["implementation"],
    verification: { required: ["unit"] },
    budget,
    policyRef: "p96-v1",
  });
}

function task(id: string, factoryId: string, deps: string[], req: string) {
  return TaskSpec.parse({
    schemaVersion: FABRIC_SCHEMA_VERSION,
    id,
    factoryId,
    projectId: "project-demo",
    planRevision: 1,
    objective: `Task ${id}`,
    requirements: [req],
    dependsOn: deps,
  });
}

function twoNodeRecord() {
  return createFabricProjectRecord({
    project: projectSpec(),
    factories: [factory("factory-a", [], "REQ-A-001"), factory("factory-b", ["factory-a"], "REQ-B-001")],
    tasks: [
      task("task-a", "factory-a", [], "REQ-A-001"),
      task("task-b", "factory-b", ["task-a"], "REQ-B-001"),
    ],
    planRevision: 1,
    at: at(0),
  });
}

const dirs: string[] = [];
afterEach(() => {
  while (dirs.length) {
    const d = dirs.pop();
    if (d) rmSync(d, { recursive: true, force: true });
  }
});

describe("EPIC-P96 T96.4: DAG / Ready-Queue / Leases / Outbox / Restart", () => {
  it("hasCycle erkennt Zyklen im Task-Graph", () => {
    const tasks = [
      task("task-a", "factory-a", ["task-b"], "REQ-A-001"),
      task("task-b", "factory-a", ["task-a"], "REQ-B-001"),
    ];
    expect(hasCycle(taskDependencyGraph(tasks))).toBe(true);
  });

  it("createFabricProjectRecord lehnt zyklische Pläne ab", () => {
    expect(() =>
      createFabricProjectRecord({
        project: projectSpec(),
        factories: [
          factory("factory-a", ["factory-b"], "REQ-A-001"),
          factory("factory-b", ["factory-a"], "REQ-B-001"),
        ],
        tasks: [
          task("task-a", "factory-a", [], "REQ-A-001"),
          task("task-b", "factory-b", [], "REQ-B-001"),
        ],
        planRevision: 1,
        at: at(0),
      }),
    ).toThrow(/Zyklus/);
  });

  it("Ready-Queue: nur Tasks ohne offene Deps (AC-P96-3)", () => {
    const runtime = new FabricProjectRuntime(twoNodeRecord());
    expect(runtime.readyTaskIds()).toEqual(["task-a"]);
    expect(runtime.readyFactoryIds()).toEqual(["factory-a"]);

    runtime.setTaskStatus("task-a", "succeeded", at(1));
    runtime.setFactoryStatus("factory-a", "accepted", at(1));
    expect(runtime.readyTaskIds()).toEqual(["task-b"]);
    expect(runtime.readyFactoryIds()).toEqual(["factory-b"]);
  });

  it("Lease + Fencing: stale Token wird verworfen (AC-P96-7)", () => {
    const runtime = new FabricProjectRuntime(twoNodeRecord());
    reconcileFabricProject(runtime, at(1));
    const first = runtime.acquireLease({
      taskId: "task-a",
      holderId: "worker-1",
      ttlMs: 60_000,
      at: at(2),
    });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.lease.fencingToken).toBe(1);
    expect(runtime.assertFence("task-a", 1).ok).toBe(true);
    // T96.18: mit Zeitstempel gilt die Frist — eine abgelaufene, noch nicht reconcilte Lease liefert nicht weiter.
    expect(runtime.assertFence("task-a", 1, at(30)).ok).toBe(true);
    const expired = runtime.assertFence("task-a", 1, at(62));
    expect(expired.ok).toBe(false);
    if (!expired.ok) expect(expired.reason).toMatch(/abgelaufen/);

    runtime.revokeLease(first.lease.id, at(3), "stale");
    reconcileFabricProject(runtime, at(4));
    const second = runtime.acquireLease({
      taskId: "task-a",
      holderId: "worker-2",
      ttlMs: 60_000,
      at: at(5),
    });
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.lease.fencingToken).toBe(2);
    const stale = runtime.assertFence("task-a", 1);
    expect(stale.ok).toBe(false);
    if (!stale.ok) expect(stale.reason).toMatch(/Stale fencing|Fencing mismatch|Keine aktive/);
    expect(runtime.assertFence("task-a", 2).ok).toBe(true);
  });

  it("Cancel propagiert auf Tasks, Factories und Leases (AC-P96-7)", () => {
    const runtime = new FabricProjectRuntime(twoNodeRecord());
    reconcileFabricProject(runtime, at(1));
    runtime.acquireLease({ taskId: "task-a", holderId: "w", ttlMs: 60_000, at: at(2) });
    runtime.cancel(at(3));
    const snap = runtime.snapshot();
    expect(snap.phase).toBe("cancelled");
    expect(snap.tasks.every((t) => t.status === "cancelled")).toBe(true);
    expect(snap.factories.every((f) => f.status === "cancelled")).toBe(true);
    expect(snap.leases.every((l) => l.revokedAt !== null)).toBe(true);
    expect(snap.outbox.some((e) => e.kind === "project.cancel")).toBe(true);
    expect(runtime.acquireLease({ taskId: "task-a", holderId: "w", ttlMs: 1, at: at(4) }).ok).toBe(
      false,
    );
  });

  it("Reconciler-Tick: Ready + Outbox ohne LLM; Restart idempotent", () => {
    const dir = mkdtempSync(join(tmpdir(), "fabric-t964-"));
    dirs.push(dir);
    const store = new FabricProjectStore(dir);
    const runtime = new FabricProjectRuntime(twoNodeRecord());
    store.put(runtime.snapshot());

    const r1 = reconcileFabricProject(runtime, at(1), { store });
    expect(r1.promotedReady).toEqual(["task-a"]);
    expect(r1.phase).toBe("executing");
    expect(r1.persisted).toBe(true);
    const dispatchKeys = r1.outboxPending.filter((e) => e.kind === "task.dispatch").map((e) => e.idempotencyKey);
    expect(dispatchKeys).toEqual(["task.dispatch:task-a:r1:f0"]);
    expect(r1.outboxPending.some((e) => e.payload.taskId === "task-b")).toBe(false);

    const r2 = reconcileFabricProject(runtime, at(2), { store });
    expect(r2.persisted).toBe(false);
    expect(runtime.pendingOutbox().filter((e) => e.kind === "task.dispatch")).toHaveLength(1);

    // Restart: frischer Store + Runtime — Outbox nicht verdoppelt
    const store2 = store.reopen();
    const loaded = store2.load("project-demo");
    expect(loaded).not.toBeNull();
    if (!loaded) return;
    const runtime2 = new FabricProjectRuntime(loaded);
    const r3 = reconcileFabricProject(runtime2, at(3), { store: store2 });
    expect(runtime2.pendingOutbox().filter((e) => e.kind === "task.dispatch")).toHaveLength(1);
    expect(r3.outboxPending.filter((e) => e.kind === "task.dispatch")).toHaveLength(1);

    // Abgelaufene Lease → Recovery-Outbox, erneuter Dispatch-Versuch mit neuem Fence-Key
    const lease = runtime2.acquireLease({
      taskId: "task-a",
      holderId: "w",
      ttlMs: 1,
      at: at(4),
    });
    expect(lease.ok).toBe(true);
    store2.put(runtime2.snapshot());
    const afterExpiry = reconcileFabricProject(runtime2, at(10), { store: store2 });
    expect(afterExpiry.recoveredLeases.length).toBe(1);
    expect(runtime2.snapshot().tasks.find((t) => t.spec.id === "task-a")?.status).toBe("ready");
    const keys = runtime2
      .pendingOutbox()
      .filter((e) => e.kind === "task.dispatch")
      .map((e) => e.idempotencyKey)
      .sort();
    expect(keys).toContain("task.dispatch:task-a:r1:f0");
    expect(keys).toContain("task.dispatch:task-a:r1:f1");
  });

  it("Outbox markDispatched/completed: kein Doppelabschluss", () => {
    const runtime = new FabricProjectRuntime(twoNodeRecord());
    reconcileFabricProject(runtime, at(1));
    const entry = runtime.pendingOutbox()[0]!;
    expect(runtime.markOutboxDispatched(entry.id, at(2))).toBe(true);
    expect(runtime.markOutboxDispatched(entry.id, at(3))).toBe(false);
    expect(runtime.markOutboxCompleted(entry.id, at(4))).toBe(true);
    expect(runtime.markOutboxCompleted(entry.id, at(5))).toBe(false);
    expect(runtime.pendingOutbox()).toHaveLength(0);
  });
});
