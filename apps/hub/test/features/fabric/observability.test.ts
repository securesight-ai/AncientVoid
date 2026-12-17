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
  FabricService,
} from "../../../src/features/fabric/application/service.ts";
import {
  buildFabricProjectView,
  toFabricProjectSummary,
} from "../../../src/features/fabric/domain/observability.ts";
import {
  createFabricProjectRecord,
  FabricProjectRuntime,
} from "../../../src/features/fabric/domain/project-runtime.ts";
import {
  reconcileFabricProject,
} from "../../../src/features/fabric/domain/reconciler.ts";
import { FabricProjectStore } from "../../../src/features/fabric/infrastructure/store.ts";

const sha = (n = 1) => n.toString(16).padStart(40, "0");
const at = (sec = 0) => new Date(Date.UTC(2026, 11, 2, 3, 0, sec)).toISOString();

const budget = {
  maxActiveAgents: 2,
  maxRepairAttempts: 3,
  maxReplans: 2,
  maxRuntimeMinutes: 120,
  completionReserveMinutes: 10,
};

function projectSpec(id = "project-demo") {
  return ProjectSpec.parse({
    schemaVersion: FABRIC_SCHEMA_VERSION,
    id,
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
    phase: "executing",
  });
}

const dirs: string[] = [];
afterEach(() => {
  while (dirs.length) {
    const d = dirs.pop();
    if (d) rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
});

describe("EPIC-P96 T96.11: Observability / Stop-Resume (AC-P96-7/11 Q23)", () => {
  it("View zeigt DAG, Budget, Evidence, Blocker und Capture/Sync (Q23)", () => {
    const view = buildFabricProjectView({
      record: twoNodeRecord(),
      evidence: [
        {
          id: "ev-1",
          requirement: "REQ-A-001",
          factoryId: "factory-a",
          taskId: "task-a",
          result: "stale",
          dependsOn: [],
        },
      ],
    });
    expect(view.topology).toBe("fabric");
    expect(view.dag.map((n) => n.id)).toEqual(["factory-a", "factory-b", "task-a", "task-b"]);
    expect(view.dag.find((n) => n.id === "factory-b")?.dependsOn).toEqual(["factory-a"]);
    expect(view.budget.root.maxRuntimeMinutes).toBe(120);
    expect(view.budget.remainingSpendable?.maxRuntimeMinutes).toBe(110);
    expect(view.evidence.counts).toMatchObject({ total: 1, stale: 1 });
    expect(view.blockers.some((b) => b.code === "evidence")).toBe(true);
    expect(view.captureSync.entireAdapter).toBe("deferred");
    expect(view.captureSync.captureStatus).toBe("not-applicable");
    expect(view.completion.status).toBe("none");
  });

  it("mehr als 64 Blocker: die View bleibt gültig, strukturelle Blocker stehen vor Evidence", () => {
    const evidence = Array.from({ length: 100 }, (_, i) => ({ id: `ev-${i}`, requirement: "REQ-A-001", factoryId: "factory-a", taskId: "task-a", result: "stale" as const, dependsOn: [] }));
    // Vorher: ZodError (Schema .max(64)) → service.list() 500 für alle Projekte.
    const view = buildFabricProjectView({ record: { ...twoNodeRecord(), pausedAt: at(1) }, evidence });
    expect(view.blockers).toHaveLength(64);
    expect(view.blockers[0]).toMatchObject({ code: "paused" });
    expect(view.blockers.filter((b) => b.code === "evidence")).toHaveLength(63);
    expect(view.evidence.counts.stale).toBe(100);
    expect(toFabricProjectSummary(view).blockerCount).toBe(64);
  });

  it("Single-Factory-Plan wird als topology=single markiert", () => {
    const record = createFabricProjectRecord({
      project: projectSpec("project-single"),
      factories: [
        FactoryContract.parse({
          schemaVersion: FABRIC_SCHEMA_VERSION,
          id: "factory-only",
          blueprint: "general-purpose",
          projectId: "project-single",
          revision: 1,
          objective: "one",
          requirements: ["REQ-A-001"],
          ownership: { write: ["src/**"], read: ["**"], resources: [] },
          dependencies: [],
          deliverables: ["implementation"],
          verification: { required: ["unit"] },
          budget,
          policyRef: "p96-v1",
        }),
      ],
      tasks: [
        TaskSpec.parse({
          schemaVersion: FABRIC_SCHEMA_VERSION,
          id: "task-only",
          factoryId: "factory-only",
          projectId: "project-single",
          planRevision: 1,
          objective: "one",
          requirements: ["REQ-A-001"],
          dependsOn: [],
        }),
      ],
      planRevision: 1,
      at: at(0),
    });
    expect(buildFabricProjectView({ record }).topology).toBe("single");
  });

  it("pause stoppt Reconciler; resume setzt fort (AC-P96-7)", () => {
    const runtime = new FabricProjectRuntime(twoNodeRecord());
    expect(runtime.pause(at(1))).toEqual({ ok: true });
    expect(runtime.isPaused()).toBe(true);
    const paused = reconcileFabricProject(runtime, at(2));
    expect(paused.promotedReady).toEqual([]);
    expect(paused.persisted).toBe(false);
    expect(runtime.resume(at(3))).toEqual({ ok: true });
    expect(runtime.isPaused()).toBe(false);
    const resumed = reconcileFabricProject(runtime, at(4));
    expect(resumed.promotedReady.length + resumed.promotedFactories.length).toBeGreaterThan(0);
  });

  it("FabricService list/stop/resume/cancel persistiert (K7)", () => {
    const dir = mkdtempSync(join(tmpdir(), "fabric-obs-"));
    dirs.push(dir);
    const service = new FabricService(new FabricProjectStore(dir));
    service.put(twoNodeRecord());
    expect(service.list()).toHaveLength(1);
    const stopped = service.stop("project-demo", at(5));
    expect(stopped.ok).toBe(true);
    if (stopped.ok) expect(stopped.view.paused).toBe(true);
    const resumed = service.resume("project-demo", at(6));
    expect(resumed.ok).toBe(true);
    if (resumed.ok) expect(resumed.view.paused).toBe(false);
    const cancelled = service.cancel("project-demo", at(7));
    expect(cancelled.ok).toBe(true);
    if (cancelled.ok) {
      expect(cancelled.view.phase).toBe("cancelled");
      expect(cancelled.view.blockers.some((b) => b.code === "cancelled")).toBe(true);
    }
    const reopened = new FabricService(new FabricProjectStore(dir));
    expect(reopened.view("project-demo")?.phase).toBe("cancelled");
  });
});
