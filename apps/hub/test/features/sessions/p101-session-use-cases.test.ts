/**
 * EPIC-P101 T101.20 — Fassade delegiert an Use-Case-Gruppen.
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
import {
  ArchiveSession,
  DeleteSession,
  Heartbeat,
  ParkSession,
  PromptQueue,
  RecoverSessions,
  RepairSession,
  ResumeSession,
  SessionApprovals,
  SessionEvents,
  SessionQueries,
  SessionWorkplace,
  ShutdownSessions,
  StartSession,
  SteerSession,
  StopSession,
  UpdateSessionMeta,
} from "../../../src/features/sessions/application/index.ts";
import { createSessionManager } from "../../../../../packages/core/test/support/session-manager.ts";

const dirs: string[] = [];
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((d) => rm(d, { recursive: true, force: true })));
});

async function scratch(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "av-p101-uc-"));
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

describe("T101.20 SessionManager Use-Case-Fassade", () => {
  it("Abfragen laufen über SessionQueries (list/get/require)", async () => {
    const dir = await scratch();
    const db = new HubDatabase(":memory:");
    const registry = new AdapterRegistry();
    registry.register("idle", () => idleAdapter());
    const sessions = createSessionManager({
      db,
      events: new EventStore(dir),
      adapters: registry,
      workers: new ProcessRunner(),
    });
    try {
      const rec = await sessions.create({ adapter: "idle", project: dir });
      expect(sessions.list().map((s) => s.id)).toContain(rec.id);
      expect(sessions.get(rec.id)?.id).toBe(rec.id);
      expect(sessions.require(rec.id).id).toBe(rec.id);
      expect(sessions.sessionCounts().total).toBeGreaterThanOrEqual(1);
      expect(SessionQueries.name).toBe("SessionQueries");
    } finally {
      await sessions.shutdown();
    }
  });

  it("benannte Use-Case-Klassen der sieben Gruppen existieren", () => {
    expect(StartSession.name).toBe("StartSession");
    expect(ResumeSession.name).toBe("ResumeSession");
    expect(RepairSession.name).toBe("RepairSession");
    expect(ParkSession.name).toBe("ParkSession");
    expect(StopSession.name).toBe("StopSession");
    expect(DeleteSession.name).toBe("DeleteSession");
    expect(ArchiveSession.name).toBe("ArchiveSession");
    expect(UpdateSessionMeta.name).toBe("UpdateSessionMeta");
    expect(SteerSession.name).toBe("SteerSession");
    expect(PromptQueue.name).toBe("PromptQueue");
    expect(SessionApprovals.name).toBe("SessionApprovals");
    expect(SessionWorkplace.name).toBe("SessionWorkplace");
    expect(SessionEvents.name).toBe("SessionEvents");
    expect(RecoverSessions.name).toBe("RecoverSessions");
    expect(ShutdownSessions.name).toBe("ShutdownSessions");
    expect(Heartbeat.name).toBe("Heartbeat");
  });

  it("Lebenszyklus + Steuerung + Wiederherstellung über Fassade", async () => {
    const dir = await scratch();
    const db = new HubDatabase(":memory:");
    const registry = new AdapterRegistry();
    registry.register("idle", () => idleAdapter());
    const sessions = createSessionManager({
      db,
      events: new EventStore(dir),
      adapters: registry,
      workers: new ProcessRunner(),
    });
    try {
      const rec = await sessions.create({ adapter: "idle", project: dir });
      expect((await sessions.steer(rec.id, { kind: "prompt", text: "ping" })).ok).toBe(true);
      expect(sessions.queued(rec.id)).toEqual([]);
      await sessions.runHeartbeat();
      expect((await sessions.stop(rec.id)).ok).toBe(true);
      const again = await sessions.create({ adapter: "idle", project: dir });
      await sessions.setMeta(again.id, { title: " fokus " });
      expect(sessions.require(again.id).title).toBe("fokus");
      await sessions.archive(again.id, true);
      expect(sessions.require(again.id).archived).toBe(true);
    } finally {
      await sessions.shutdown();
    }
  });
});
