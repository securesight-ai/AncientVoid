/**
 * EPIC-P101 T101.19 / T101.22 — createHubApp verdrahtet onDecision → applyApprovedSteer.
 */
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MAIN_SYNC_DEFAULTS, basicFeatures, type Adapter } from "@ancientvoid/contracts";
import { createApprovalService } from "../src/features/approvals/index.ts";
import { HubDatabase } from "../src/composition/db.ts";
import { EventStore } from "../src/features/sessions/infrastructure/eventstore.ts";
import { AdapterRegistry } from "../src/composition/adapter-registry.ts";
import { WorktreeManager, createNodeWorkspaceIo } from "../src/features/workspace/index.ts";
import { ProcessRunner } from "@ancientvoid/workers";
import { createHubApp } from "../src/composition/app.ts";
import { wireSessions } from "../src/composition/sessions.ts";
import { createOperationStore } from "../src/features/approvals/index.ts";
import { TokenService } from "../src/features/identity/infrastructure/tokens.ts";
import { hubAppDeps } from "./support/hub-app-deps.ts";

const dirs: string[] = [];
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((d) => rm(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })));
});

function idleAdapter(): Adapter {
  return {
    id: "idle",
    version: "0.0.1",
    capabilities: () => ({
      reasoning: false,
      tools: false,
      cost: false,
      steer: true,
      usage: false,
      nativeDiscovery: "none",
      nativeResume: "none",
      features: basicFeatures({ followUp: true, interrupt: true }),
    }),
    async start(_s, ctx) {
      return { sessionId: ctx.sessionId };
    },
    async steer() {
      return { ok: true };
    },
    async status() {
      return { state: "healthy" };
    },
    async stop() {},
  };
}

describe("wireSessions + createHubApp (T101.19/T101.22)", () => {
  it("createHubApp abonniert approvals.onDecision für steer.prompt", async () => {
    const dir = await mkdtemp(join(tmpdir(), "av-wire-sessions-"));
    dirs.push(dir);
    const db = new HubDatabase(":memory:");
    const approvals = createApprovalService(db);
    const registry = new AdapterRegistry();
    registry.register("idle", () => idleAdapter());
    const operations = createOperationStore(db);
    const { api: sessions } = wireSessions({
      operations,
      db,
      events: new EventStore(dir),
      adapters: registry,
      workers: new ProcessRunner(),
      workplace: new WorktreeManager(join(dir, "wt"), createNodeWorkspaceIo(process.env)),
      approvals,
      requireStepApprovals: false,
      dailyCapUsd: null,
      reportingSinks: [],
      observability: {},
      mirrorDataDir: dir,
      defaultPermissionMode: null,
      mainSyncSettings: () => ({ ...MAIN_SYNC_DEFAULTS }),
      pforte: null,
      toolPermissions: { approvals, timeoutMs: 60_000, autoApprove: true },
      aiTitles: null,
      notifier: () => undefined,
      sessionRules: { enabled: false, settings: { get: () => null, set: () => undefined } },
    });
    expect(Object.values(sessions).every((value) => typeof value === "function")).toBe(true);
    for (const key of ["host", "live", "db", "rules", "flow", "steerUC", "queueFlowUC"]) {
      expect(sessions).not.toHaveProperty(key);
    }
    const { list } = sessions;
    expect(list()).toEqual([]);
    const tokens = new TokenService(db);
    const apply = vi.spyOn(sessions, "applyApprovedSteer").mockResolvedValue({ ok: true });
    const app = await createHubApp(hubAppDeps({
      session: sessions,
      db, tokens,
      registry,
      approvals,
      // wie in der Production: dieselbe OperationStore für Hub-Routen und sessions (B1).
      operations,
      auth: { tokens, enforceTailnetIdentity: false },
    }));
    try {
      const req = approvals.create("sess-1", "write", "steer.prompt", "prompt freigeben");
      expect(approvals.decide(req.id, "approve", "tok", "pixel").ok).toBe(true);
      await approvals.drainDecisionEffects();
      expect(apply).toHaveBeenCalledWith(req.id, "pixel");
    } finally {
      apply.mockRestore();
      await app.close();
      await sessions.shutdown();
    }
  });
});
