import { describe, expect, it } from "vitest";
import { formatFabricList, formatFabricStatus } from "../src/fabric.ts";
import type { FabricProjectView } from "@ancientvoid/contracts";

const view = {
  schemaVersion: 1,
  projectId: "project-demo",
  rootIntent: "Demo",
  phase: "executing",
  planRevision: 1,
  topology: "fabric",
  paused: true,
  pausedAt: "2026-12-02T03:00:00.000Z",
  cancelledAt: null,
  updatedAt: "2026-12-02T03:00:00.000Z",
  readyTaskIds: ["task-a"],
  readyFactoryIds: ["factory-a"],
  dag: [
    { id: "factory-a", kind: "factory", status: "ready", dependsOn: [], factoryId: null, requirements: ["REQ-A-001"] },
    { id: "task-a", kind: "task", status: "ready", dependsOn: [], factoryId: "factory-a", requirements: ["REQ-A-001"] },
  ],
  budget: {
    root: {
      maxActiveAgents: 2,
      maxRepairAttempts: 3,
      maxReplans: 2,
      maxRuntimeMinutes: 120,
      completionReserveMinutes: 10,
    },
    remainingSpendable: {
      maxActiveAgents: 2,
      maxRepairAttempts: 3,
      maxReplans: 2,
      maxRuntimeMinutes: 110,
      completionReserveMinutes: 0,
    },
    remainingReserveMinutes: 10,
    activeReservations: 0,
  },
  evidence: { counts: { total: 0, pass: 0, fail: 0, stale: 0, unknown: 0 }, entries: [] },
  blockers: [{ code: "paused", message: "paused", ref: "project-demo" }],
  captureSync: {
    captureStatus: "not-applicable",
    syncStatus: "not-required",
    entireAdapter: "deferred",
    note: "EntireAdapter nicht angebunden",
  },
  completion: { status: "none", reportId: null, humanInterventions: 0, estimatedCostMinutes: null },
  factoryStatuses: { "factory-a": "ready" },
  taskStatuses: { "task-a": "ready" },
} as FabricProjectView;

describe("hubctl fabric formatters (T96.11)", () => {
  it("list zeigt leere und befüllte Kurzliste", () => {
    expect(formatFabricList([])).toEqual(["no fabric projects"]);
    expect(formatFabricList([
      {
        projectId: "project-demo",
        phase: "executing",
        topology: "fabric",
        paused: true,
        blockerCount: 1,
        updatedAt: view.updatedAt,
        rootIntent: "Demo",
      },
    ])[0]).toContain("project-demo");
  });

  it("status zeigt Graph, Budget, Blocker, Capture (Q23)", () => {
    const lines = formatFabricStatus(view);
    expect(lines.some((l) => l.includes("topology=fabric"))).toBe(true);
    expect(lines.some((l) => l.includes("budget:"))).toBe(true);
    expect(lines.some((l) => l.includes("[paused]"))).toBe(true);
    expect(lines.some((l) => l.includes("capture:"))).toBe(true);
    expect(lines.some((l) => l.includes("factory factory-a"))).toBe(true);
  });
});

describe("formatFabricMetrics (T96.14 S6m)", () => {
  it("unbekannte Werte erscheinen als —, nie als 0", async () => {
    const { formatFabricMetrics } = await import("../src/fabric.ts");
    const lines = formatFabricMetrics({
      projectId: "project-demo",
      tasks: [{ taskId: "t1", attempts: 1, queueMs: 0, runMs: 300000, outcome: "verified", costUsd: null, tokensEst: null }],
      totals: { tasks: 1, attempts: 1, verified: 1, runMs: 300000, costUsd: null, tokensEst: null, humanInterventions: 0, dispatchFailures: 0 },
    });
    expect(lines[0]).toContain("cost=— tokens~=—");
    expect(lines[1]).toContain("run=300000ms");
    expect(lines[1]).toContain("cost=—");
  });
});
