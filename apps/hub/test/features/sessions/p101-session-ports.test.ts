/**
 * EPIC-P101 T101.19 — Ports + Options-Objekt + onDecision-Rückweg.
 */
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { basicFeatures, type Adapter } from "@ancientvoid/contracts";
import { ProcessRunner } from "@ancientvoid/workers";
import { AdapterRegistry } from "../../../../../packages/core/src/platform/adapter-registry.ts";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { HubDatabase } from "../../../../../packages/core/src/platform/db.ts";
import { SqliteSessionRepository } from "../../../src/features/sessions/infrastructure/sqlite-session-repository.ts";
import { createSessionManager } from "../../../../../packages/core/test/support/session-manager.ts";
import { hubApprovals } from "../../../../../packages/core/test/support/approvals-hub.ts";

const dirs: string[] = [];
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((d) => rm(d, { recursive: true, force: true })));
});

async function scratch(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "av-p101-ports-"));
  dirs.push(dir);
  return dir;
}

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

describe("T101.19 SessionManagerOptions + ports", () => {
  it("nimmt ein Options-Objekt statt Positionsparametern", async () => {
    const dir = await scratch();
    const db = new HubDatabase(":memory:");
    const registry = new AdapterRegistry();
    registry.register("idle", () => idleAdapter());
    const events = new EventStore(dir);
    const repo = new SqliteSessionRepository(db);
    const sessions = createSessionManager({
      db,
      events,
      adapters: registry,
      workers: new ProcessRunner(),
      repo,
    });
    try {
      const rec = await sessions.create({ adapter: "idle", project: dir });
      expect(repo.get(rec.id)?.id).toBe(rec.id);
      expect(sessions.list().map((s) => s.id)).toContain(rec.id);
    } finally {
      await sessions.shutdown();
    }
  });

  it("bindet toolPermissions über Options", async () => {
    const dir = await scratch();
    const db = new HubDatabase(":memory:");
    const registry = new AdapterRegistry();
    registry.register("idle", () => idleAdapter());
    const { approvals } = hubApprovals(db);
    const sessions = createSessionManager({
      db,
      events: new EventStore(dir),
      adapters: registry,
      workers: new ProcessRunner(),
      approvals,
      workspaceApprovals: approvals,
      toolPermissions: { approvals, timeoutMs: 60_000, autoApprove: true },
      notifier: () => undefined,
    });
    try {
      const rec = await sessions.create({ adapter: "idle", project: dir });
      const poll = await sessions.requestToolPermission(rec.id, {
        toolName: "Bash",
        input: { command: "true" },
        toolUseId: "t1",
      });
      expect(poll).toBeTruthy();
    } finally {
      await sessions.shutdown();
    }
  });
});

describe("T101.19 approvals.onDecision", () => {
  it("decide feuert Listener und drainDecisionEffects wartet", async () => {
    const db = new HubDatabase(":memory:");
    const { approvals } = hubApprovals(db);
    const seen: string[] = [];
    approvals.onDecision(async (request) => {
      seen.push(`${request.status}:${request.action}`);
    });
    const req = approvals.create("s1", "write", "steer.prompt", "weiter");
    expect(approvals.decide(req.id, "approve", "tok", "pixel").ok).toBe(true);
    await approvals.drainDecisionEffects();
    expect(seen).toEqual(["approved:steer.prompt"]);
  });
});
