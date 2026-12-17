import { describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { HubDatabase } from "../../../src/composition/db.ts";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { collectHealth } from "../../../src/features/observability/application/health.ts";
import { ProcessRunner } from "@ancientvoid/workers";
import { createAdapter as createDummy } from "@ancientvoid/adapter-dummy";
import { createSessionManager } from "../../../../../apps/hub/test/support/session-manager.ts";

describe("collectHealth (T4.5-4)", () => {
  it("reports ok when db and event store probe succeed", async () => {
    const dir = await mkdtemp(join(tmpdir(), "ancientvoid-health-"));
    const db = new HubDatabase(":memory:");
    const store = new EventStore(dir);
    const registry = new AdapterRegistry();
    registry.register("dummy", createDummy);
    const sessions = createSessionManager({ db: db, events: store, adapters: registry, workers: new ProcessRunner() });
    try {
      const report = await collectHealth({
        startedAt: Date.now() - 1500,
        sessions,
        registry,
        store,
      });
      expect(report.ok).toBe(true);
      expect(report.status).toBe("ok");
      expect(report.checks.database.ok).toBe(true);
      expect(report.checks.eventStore.ok).toBe(true);
      expect(report.checks.memory).toMatchObject({ level: "ok", ok: true });
      expect(report.sessions.total).toBe(0);
      expect(report.adapters.some((a) => a.id === "dummy")).toBe(true);
      expect(report.uptimeSec).toBeGreaterThanOrEqual(1);
    } finally {
      await sessions.shutdown();
      db.close();
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });

  it("goes down when the event store probe fails", async () => {
    const dir = await mkdtemp(join(tmpdir(), "ancientvoid-health-"));
    const db = new HubDatabase(":memory:");
    const store = new EventStore(dir);
    const registry = new AdapterRegistry();
    const sessions = createSessionManager({ db: db, events: store, adapters: registry, workers: new ProcessRunner() });
    try {
      const report = await collectHealth({
        startedAt: Date.now(),
        sessions,
        registry,
        store: {
          probe: async () => {
            throw new Error("disk full");
          },
        },
      });
      expect(report.ok).toBe(false);
      expect(report.status).toBe("down");
      expect(report.checks.eventStore.ok).toBe(false);
      expect(report.checks.eventStore.detail).toMatch(/disk full/);
    } finally {
      await sessions.shutdown();
      db.close();
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });
});
