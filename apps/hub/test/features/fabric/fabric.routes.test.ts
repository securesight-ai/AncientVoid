import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { HubDatabase } from "../../../src/composition/db.ts";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import {
  FabricService,
} from "../../../src/features/fabric/application/service.ts";
import {
  createFabricProjectRecord,
} from "../../../src/features/fabric/domain/project-runtime.ts";
import { FABRIC_SCHEMA_VERSION, FactoryContract, ProjectSpec, TaskSpec } from "@ancientvoid/contracts";
import { ProcessRunner } from "@ancientvoid/workers";
import { createHubApp } from "../../../src/composition/app.ts";
import { operationOf } from "../../../src/composition/policy-operations.ts";
import { createSessionManager } from "../../../../../apps/hub/test/support/session-manager.ts";
import { TokenService } from "../../../src/features/identity/infrastructure/tokens.ts";
import { FabricProjectStore } from "../../../src/features/fabric/infrastructure/store.ts";
import { hubAppDeps } from "../../support/hub-app-deps.ts";


const sha = (n = 1) => n.toString(16).padStart(40, "0");
const budget = {
  maxActiveAgents: 2,
  maxRepairAttempts: 3,
  maxReplans: 2,
  maxRuntimeMinutes: 60,
  completionReserveMinutes: 5,
};

describe("EPIC-P96 T96.11: Fabric-Routen Policy", () => {
  it("GET → fabric.read, Steuerung → fabric.control", () => {
    expect(operationOf("GET", "/api/fabric/projects", undefined)).toBe("fabric.read");
    expect(operationOf("GET", "/api/fabric/projects/project-demo", undefined)).toBe("fabric.read");
    expect(operationOf("POST", "/api/fabric/projects/project-demo/stop", {})).toBe("fabric.control");
    expect(operationOf("POST", "/api/fabric/projects/project-demo/resume", {})).toBe("fabric.control");
    expect(operationOf("POST", "/api/fabric/projects/project-demo/cancel", {})).toBe("fabric.control");
  });
});

describe("EPIC-P96 T96.11: Fabric HTTP Observability", () => {
  let dir: string;
  let app: FastifyInstance;
  let fabric: FabricService;
  const auth: Record<string, { authorization: string }> = {};

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "av-hub-fabric-"));
    const db = new HubDatabase(":memory:");
    const store = new EventStore(dir);
    const sessions = createSessionManager({
                                          db: db,
                                          events: store,
                                          adapters: new AdapterRegistry(),
                                          workers: new ProcessRunner(),
                                        });
    const tokens = new TokenService(db);
    for (const [name, label] of [
      ["human", "handy"],
      ["agent", "agent:mcp"],
      ["fleet", "fleet:home"],
    ] as const) {
      auth[name] = { authorization: `Bearer ${tokens.issue(label).token}` };
    }
    fabric = new FabricService(new FabricProjectStore(join(dir, "fabric")));
    fabric.put(
      createFabricProjectRecord({
        project: ProjectSpec.parse({
          schemaVersion: FABRIC_SCHEMA_VERSION,
          id: "project-demo",
          rootIntent: "Observability demo",
          requirements: ["REQ-A-001"],
          target: { repo: "/tmp/demo", baseSha: sha(1), targetRef: "main" },
          budget,
          policyRef: "p96-v1",
          acceptanceProfile: "default",
        }),
        factories: [
          FactoryContract.parse({
            schemaVersion: FABRIC_SCHEMA_VERSION,
            id: "factory-a",
            blueprint: "general-purpose",
            projectId: "project-demo",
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
        ],
        tasks: [
          TaskSpec.parse({
            schemaVersion: FABRIC_SCHEMA_VERSION,
            id: "task-a",
            factoryId: "factory-a",
            projectId: "project-demo",
            planRevision: 1,
            objective: "A",
            requirements: ["REQ-A-001"],
            dependsOn: [],
          }),
        ],
        planRevision: 1,
        at: "2026-12-02T03:00:00.000Z",
        phase: "executing",
      }),
    );
    app = await createHubApp(hubAppDeps({ session: sessions,
      db, tokens,
      registry: new AdapterRegistry(),
      auth: { tokens, enforceTailnetIdentity: false },
      store,
      dataDir: dir,
      fabric,
    }));
  });

  afterAll(async () => {
    await app.close().catch(() => undefined);
    await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });

  it("Liste und Detail für Mensch und Agent; Stop nur Mensch", async () => {
    const human = auth.human!;
    const agent = auth.agent!;
    const listHuman = await app.inject({ method: "GET", url: "/api/fabric/projects", headers: human });
    expect(listHuman.statusCode).toBe(200);
    expect(listHuman.json().projects).toHaveLength(1);

    const listAgent = await app.inject({ method: "GET", url: "/api/fabric/projects", headers: agent });
    expect(listAgent.statusCode).toBe(200);

    const detail = await app.inject({ method: "GET", url: "/api/fabric/projects/project-demo", headers: human });
    expect(detail.statusCode).toBe(200);
    expect(detail.json()).toMatchObject({
      projectId: "project-demo",
      topology: "single",
      captureSync: { entireAdapter: "deferred" },
    });
    expect(detail.json().dag.length).toBeGreaterThan(0);
    expect(detail.json().budget.root.maxRuntimeMinutes).toBe(60);

    expect(
      (
        await app.inject({
          method: "POST",
          url: "/api/fabric/projects/project-demo/stop",
          headers: agent,
          payload: {},
        })
      ).statusCode,
    ).toBe(403);

    const stopped = await app.inject({
      method: "POST",
      url: "/api/fabric/projects/project-demo/stop",
      headers: human,
      payload: {},
    });
    expect(stopped.statusCode).toBe(200);
    expect(stopped.json().paused).toBe(true);

    const resumed = await app.inject({
      method: "POST",
      url: "/api/fabric/projects/project-demo/resume",
      headers: human,
      payload: {},
    });
    expect(resumed.statusCode).toBe(200);
    expect(resumed.json().paused).toBe(false);
  });
});
