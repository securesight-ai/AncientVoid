import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import type { SessionsService as SessionManager } from "../../../src/features/sessions/application/sessions-service.ts";
import { HubDatabase } from "../../../src/composition/db.ts";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { InMemoryMetrics } from "../../../src/composition/metrics.ts";
import { ProcessRunner } from "@ancientvoid/workers";
import { createAdapter as createDummy } from "@ancientvoid/adapter-dummy";
import { createHubApp } from "../../../src/composition/app.ts";
import { createSessionManager } from "../../../../../apps/hub/test/support/session-manager.ts";
import { TokenService } from "../../../src/features/identity/infrastructure/tokens.ts";
import { hubAppDeps } from "../../support/hub-app-deps.ts";


describe("observability endpoints (T4.5-4 / AC-P4.5-2)", () => {
  let dir: string;
  let app: FastifyInstance;
  let token: string;
  let metrics: InMemoryMetrics;
  let sessions: SessionManager;

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "ancientvoid-obs-"));
    const db = new HubDatabase(":memory:");
    const store = new EventStore(dir);
    const registry = new AdapterRegistry();
    registry.register("dummy", createDummy, { eventsPerSecond: 20, autoStopAfterEvents: 8 });
    metrics = new InMemoryMetrics();
    sessions = createSessionManager({
                                    db: db,
                                    events: store,
                                    adapters: registry,
                                    workers: new ProcessRunner(),
                                    dailyCapUsd: null,
                                    reportingSinks: [],
                                    observability: {
      metrics,
    },
                                  });
    const tokens = new TokenService(db);
    token = tokens.issue("obs-device").token;
    app = await createHubApp(hubAppDeps({ session: sessions,
      db, tokens,
      registry,
      auth: { tokens, enforceTailnetIdentity: false },
      store,
      metrics,
      startedAt: Date.now() - 2000,
    }));
  });

  afterAll(async () => {
    await sessions.shutdown().catch(() => undefined);
    await app.close().catch(() => undefined);
    await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });

  it("health stays open and reports checks + session counts", async () => {
    const res = await app.inject({ method: "GET", url: "/api/health?probe=1" });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.ok).toBe(true);
    expect(body.status).toBe("ok");
    expect(body.checks.database.ok).toBe(true);
    expect(body.checks.eventStore.ok).toBe(true);
    expect(body.sessions).toEqual({ live: 0, total: 0, byStatus: {} });
    expect(body.adapters.some((a: { id: string }) => a.id === "dummy")).toBe(true);
    expect(typeof body.serverTime).toBe("string");
    expect(body.uptimeSec).toBeGreaterThanOrEqual(2);
  });

  it("ready stays open and is 200 when checks pass", async () => {
    const res = await app.inject({ method: "GET", url: "/api/ready" });
    expect(res.statusCode).toBe(200);
    expect(res.json().ok).toBe(true);
  });

  it("metrics requires a token", async () => {
    const denied = await app.inject({ method: "GET", url: "/api/metrics" });
    expect(denied.statusCode).toBe(401);
  });

  it("metrics counts events_appended after a dummy session", async () => {
    const created = await app.inject({
      method: "POST",
      url: "/api/sessions",
      headers: { authorization: `Bearer ${token}` },
      payload: { adapter: "dummy", project: dir, prompt: "hi" },
    });
    expect(created.statusCode).toBe(201);
    const res = await app.inject({
      method: "GET",
      url: "/api/metrics",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.counters.sessions_started).toBeGreaterThanOrEqual(1);
    expect(body.counters.events_appended).toBeGreaterThanOrEqual(1);
    expect(body.gauges.sessions_live).toBeGreaterThanOrEqual(1);
  });
});

describe("ready 503 when a check is red (T4.5-4)", () => {
  it("returns 503 and ok:false when the event store probe throws", async () => {
    const dir = await mkdtemp(join(tmpdir(), "ancientvoid-ready-"));
    const db = new HubDatabase(":memory:");
    const store = new EventStore(dir);
    const registry = new AdapterRegistry();
    const sessions = createSessionManager({ db: db, events: store, adapters: registry, workers: new ProcessRunner() });
    const tokens = new TokenService(db);
    const brokenStore = {
      probe: async () => {
        throw new Error("disk full");
      },
    };
    const app = await createHubApp(hubAppDeps({ session: sessions,
      db, tokens,
      registry,
      auth: { tokens, enforceTailnetIdentity: false },
      store: brokenStore,
    }));
    try {
      const res = await app.inject({ method: "GET", url: "/api/ready" });
      expect(res.statusCode).toBe(503);
      expect(res.json().ok).toBe(false);
      const health = await app.inject({ method: "GET", url: "/api/health" });
      expect(health.statusCode).toBe(200);
      expect(health.json().ok).toBe(false);
      expect(health.json().status).toBe("down");
    } finally {
      await sessions.shutdown().catch(() => undefined);
      await app.close().catch(() => undefined);
      db.close();
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });
});
