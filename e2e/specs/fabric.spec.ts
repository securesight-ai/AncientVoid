import { join } from "node:path";
import { test, expect } from "../support/fixtures.ts";
import { createFabricProjectRecord } from "../../apps/hub/src/features/fabric/domain/project-runtime.ts";
import { FabricService } from "../../apps/hub/src/features/fabric/application/service.ts";
import { FABRIC_SCHEMA_VERSION, FactoryContract, ProjectSpec, TaskSpec } from "@ancientvoid/contracts";
import { FabricProjectStore } from "../../apps/hub/src/features/fabric/infrastructure/store.ts";

/**
 * EPIC-P96 T96.11 / AC-P96-11: Fabric-Observability in PWA + API.
 * LoopPanel bleibt die Session-Fläche (loops.spec); hier die Projekt-Fläche.
 */

const sha = (n = 1) => n.toString(16).padStart(40, "0");
const budget = {
  maxActiveAgents: 2,
  maxRepairAttempts: 3,
  maxReplans: 2,
  maxRuntimeMinutes: 90,
  completionReserveMinutes: 10,
};

function seedFabric(dataDir: string): void {
  const service = new FabricService(new FabricProjectStore(join(dataDir, "fabric")));
  service.put(
    createFabricProjectRecord({
      project: ProjectSpec.parse({
        schemaVersion: FABRIC_SCHEMA_VERSION,
        id: "project-e2e",
        rootIntent: "E2E Fabric Observability",
        requirements: ["REQ-A-001", "REQ-B-001"],
        target: { repo: "/tmp/e2e", baseSha: sha(1), targetRef: "main" },
        budget,
        policyRef: "p96-v1",
        acceptanceProfile: "default",
      }),
      factories: [
        FactoryContract.parse({
          schemaVersion: FABRIC_SCHEMA_VERSION,
          id: "factory-a",
          blueprint: "general-purpose",
          projectId: "project-e2e",
          revision: 1,
          objective: "A",
          requirements: ["REQ-A-001"],
          ownership: { write: ["src/**"], read: ["**"], resources: [] },
          dependencies: [],
          deliverables: ["implementation"],
          verification: { required: ["unit"] },
          budget,
          policyRef: "p96-v1",
        }),
        FactoryContract.parse({
          schemaVersion: FABRIC_SCHEMA_VERSION,
          id: "factory-b",
          blueprint: "general-purpose",
          projectId: "project-e2e",
          revision: 1,
          objective: "B",
          requirements: ["REQ-B-001"],
          ownership: { write: ["pkg/**"], read: ["**"], resources: [] },
          dependencies: ["factory-a"],
          deliverables: ["implementation"],
          verification: { required: ["unit"] },
          budget,
          policyRef: "p96-v1",
        }),
      ],
      tasks: [
        TaskSpec.parse({
          schemaVersion: FABRIC_SCHEMA_VERSION,
          id: "task-a",
          factoryId: "factory-a",
          projectId: "project-e2e",
          planRevision: 1,
          objective: "A",
          requirements: ["REQ-A-001"],
          dependsOn: [],
        }),
        TaskSpec.parse({
          schemaVersion: FABRIC_SCHEMA_VERSION,
          id: "task-b",
          factoryId: "factory-b",
          projectId: "project-e2e",
          planRevision: 1,
          objective: "B",
          requirements: ["REQ-B-001"],
          dependsOn: ["task-a"],
        }),
      ],
      planRevision: 1,
      at: "2026-12-02T03:30:00.000Z",
      phase: "executing",
    }),
  );
}

test.describe("Fabric Observability (EPIC-P96 T96.11)", () => {
  test("API liefert DAG/Budget/Capture; PWA zeigt Pane; Stop/Resume", async ({ app, hub }) => {
    seedFabric(hub.dataDir);

    const list = await hub.api<{ projects: { projectId: string; topology: string }[] }>("/api/fabric/projects");
    expect(list.status).toBe(200);
    expect(list.body.projects).toEqual(
      expect.arrayContaining([expect.objectContaining({ projectId: "project-e2e", topology: "fabric" })]),
    );

    const detail = await hub.api<{
      dag: { id: string }[];
      budget: { root: { maxRuntimeMinutes: number } };
      captureSync: { entireAdapter: string };
      blockers: unknown[];
    }>("/api/fabric/projects/project-e2e");
    expect(detail.status).toBe(200);
    expect(detail.body.dag.map((n) => n.id)).toEqual(
      expect.arrayContaining(["factory-a", "factory-b", "task-a", "task-b"]),
    );
    expect(detail.body.budget.root.maxRuntimeMinutes).toBe(90);
    expect(detail.body.captureSync.entireAdapter).toBe("deferred");

    await app.goto(`${hub.origin}/#/fabric`);
    await expect(app.getByTestId("fabric-pane")).toBeVisible();
    await expect(app.getByTestId("fabric-list")).toContainText("project-e2e");
    await app.getByTestId("fabric-project-project-e2e").click();
    await expect(app.getByTestId("fabric-detail")).toBeVisible();
    await expect(app.getByTestId("fabric-dag")).toContainText("factory-b");
    await expect(app.getByTestId("fabric-budget")).toContainText("90");
    await expect(app.getByTestId("fabric-capture")).toContainText("deferred");

    await app.getByRole("button", { name: "Stop" }).click();
    await expect(app.getByTestId("fabric-detail")).toContainText("pausiert");

    const stopped = await hub.api<{ paused: boolean }>("/api/fabric/projects/project-e2e");
    expect(stopped.body.paused).toBe(true);

    await app.getByRole("button", { name: "Fortsetzen" }).click();
    await expect.poll(async () => (await hub.api<{ paused: boolean }>("/api/fabric/projects/project-e2e")).body.paused).toBe(
      false,
    );
  });

  test("LoopPanel bleibt in der Session-Fläche erreichbar", async ({ app, hub }) => {
    await app.getByRole("button", { name: "Neue Session" }).click();
    await app.getByLabel("Loop", { exact: true }).selectOption("fake-loop");
    await app.getByRole("button", { name: "Starten" }).click();
    await expect(app).toHaveURL(/#\/sessions\//);
    const [record] = await hub.sessions();
    expect(record?.adapter).toBe("loop:fake-loop");
    await hub.until(async () => (await hub.events(record!.id)).some((e) => (e.payload as { kind?: string }).kind === "loop.info"), "loop.info");
    await expect(app.locator(".loop-panel")).toBeVisible();
  });
});
