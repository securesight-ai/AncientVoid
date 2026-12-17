import { describe, expect, it, beforeAll, afterAll } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import type { SessionsService as SessionManager } from "../src/features/sessions/application/sessions-service.ts";
import { HubDatabase } from "../src/composition/db.ts";
import { EventStore } from "../src/features/sessions/infrastructure/eventstore.ts";
import { AdapterRegistry } from "../src/composition/adapter-registry.ts";
import { ProcessRunner } from "@ancientvoid/workers";
import { createAdapter as createDummy } from "@ancientvoid/adapter-dummy";
import { createHubApp } from "../src/composition/app.ts";
import { createSessionManager } from "../../../apps/hub/test/support/session-manager.ts";
import { wireIdentity } from "../src/composition/identity.ts";
import { hubAppDeps } from "./support/hub-app-deps.ts";

describe("hub server", () => {
  let dir: string;
  let app: FastifyInstance;
  let token: string;
  let tokens: ReturnType<typeof wireIdentity>["tokens"];
  let sessions: SessionManager;

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "ancientvoid-srv-"));
    const db = new HubDatabase(":memory:");
    const store = new EventStore(dir);
    const registry = new AdapterRegistry();
    registry.register("dummy", createDummy, { eventsPerSecond: 10, autoStopAfterEvents: 25 });
    sessions = createSessionManager({ db: db, events: store, adapters: registry, workers: new ProcessRunner() });
    tokens = wireIdentity(db).tokens;
    token = tokens.issue("test-device").token;
    app = await createHubApp(hubAppDeps({ session: sessions,
      db, tokens,
      registry,
      auth: { tokens, enforceTailnetIdentity: false },
      store,
    }));
    await app.listen({ port: 0, host: "127.0.0.1" });
  });

  afterAll(async () => {
    await app.close().catch(() => undefined);
    await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });

  it("health stays open without auth (tailnet monitoring)", async () => {
    const res = await app.inject({ method: "GET", url: "/api/health" });
    expect(res.statusCode).toBe(200);
    expect(res.json().ok).toBe(true);
    expect(res.json().status).toBe("ok");
    expect(res.json().checks.database.ok).toBe(true);
  });

  it("rejects requests without device token (401)", async () => {
    const res = await app.inject({ method: "GET", url: "/api/sessions" });
    expect(res.statusCode).toBe(401);
  });

  it("BUG-0006: does not gate non-/api/ paths behind a token", async () => {
    // The PWA shell (index.html, its JS/CSS bundle, manifest, sw.js) must
    // be reachable without a token — a real browser never carries a
    // URL's ?token= onto the <script>/<link> requests the document
    // triggers, so gating the shell itself made TokenGate unreachable on
    // a fresh device. No pwaDir is configured in this test app, so the
    // request 404s past Fastify's default handler — the point here is
    // that it's NOT 401, proving the auth hook let it through.
    const res = await app.inject({ method: "GET", url: "/" });
    expect(res.statusCode).not.toBe(401);
  });

  it("still gates every /api/ path, including ones added after auth.ts's exemption list", async () => {
    const res = await app.inject({ method: "GET", url: "/api/sessions/does-not-exist/events" });
    expect(res.statusCode).toBe(401);
  });

  it("T2.4: /api/approvals answers a real 501 when no ApprovalService is configured, not a crash or a 404", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/api/approvals",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(501);
  });

  it("T2.5: /api/webauthn/status answers a real 501 when webauthn isn't configured", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/api/webauthn/status",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(501);
  });

  it("rejects invalid tokens (401)", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/api/sessions",
      headers: { authorization: "Bearer wrong" },
    });
    expect(res.statusCode).toBe(401);
  });

  it("accepts valid device tokens", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/api/sessions",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(200);
  });

  it("ADR-0004: GET /api/adapters/:id/usage reports supported+no-snapshot honestly for an adapter without usage", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/api/adapters/dummy/usage",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(200);
    // dummy: capabilities().usage === false — never guessed as 0% or omitted.
    expect(res.json()).toEqual({ adapterId: "dummy", supported: false, quota: null, observedAt: null });
  });

  it("GET /api/adapters/:id/usage 404s for an unregistered adapter id", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/api/adapters/does-not-exist/usage",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(404);
  });

  it("creates a session via POST /api/sessions", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/api/sessions",
      headers: { authorization: `Bearer ${token}` },
      payload: { adapter: "dummy", project: dir },
    });
    expect(res.statusCode).toBe(201);
    const record = res.json() as { id: string; status: string };
    expect(record.status).toBe("working");
  });

  it("rejects invalid session specs (400)", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/api/sessions",
      headers: { authorization: `Bearer ${token}` },
      payload: { adapter: "" },
    });
    expect(res.statusCode).toBe(400);
  });

  it("enforces tailnet identity when configured", async () => {
    const db = new HubDatabase(":memory:");
    const tokens = wireIdentity(db).tokens;
    const t = tokens.issue("tailnet-test").token;
    const strictSessions = createSessionManager({
      db: db,
      events: new EventStore(join(dir, "strict")),
      adapters: new AdapterRegistry(),
      workers: new ProcessRunner(),
    });
    const strictApp = await createHubApp(hubAppDeps({
      session: strictSessions,
      db, tokens,
      registry: new AdapterRegistry(),
      auth: { tokens, enforceTailnetIdentity: true },
    }));
    const noHeader = await strictApp.inject({
      method: "GET",
      url: "/api/sessions",
      headers: { authorization: `Bearer ${t}` },
    });
    expect(noHeader.statusCode).toBe(401);
    const withHeader = await strictApp.inject({
      method: "GET",
      url: "/api/sessions",
      headers: { authorization: `Bearer ${t}`, "tailscale-user-login": "jan@tailnet" },
    });
    expect(withHeader.statusCode).toBe(200);
    await strictApp.close();
  });


});
