import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { describe, expect, it } from "vitest";
import { ProcessRunner } from "@ancientvoid/workers";
import { HubDatabase } from "../../src/composition/db.ts";
import { EventStore } from "../../src/features/sessions/infrastructure/eventstore.ts";
import { AdapterRegistry } from "../../src/composition/adapter-registry.ts";
import { TokenService } from "../../src/features/identity/infrastructure/tokens.ts";
import { createHubApp } from "../../src/composition/app.ts";
import { disabled, isDisabled, ServiceDisabledError } from "../../src/composition/disabled/unavailable.ts";
import { registerUnavailableRoutes, UNAVAILABLE_ROUTES } from "../../src/composition/disabled/unavailable-routes.ts";
import { createSessionManager } from "../support/session-manager.ts";
import { hubAppDeps } from "../support/hub-app-deps.ts";

describe("disabled (T112.116)", () => {
  it("wirft laut bei Aufruf und Feldzugriff, nennt den Dienst und bleibt als abgeschaltet erkennbar", () => {
    const push = disabled<{ send(): void }>("push");
    expect(isDisabled(push)).toBe(true);
    expect(() => push.send()).toThrow(ServiceDisabledError);
    expect(() => push.send()).toThrow(/push ist nicht eingerichtet/);
  });

  it("ist kein Promise und stört weder await noch Inspektion", async () => {
    const service = disabled<object>("x");
    expect(await service).toBe(service);
    expect(isDisabled({})).toBe(false);
    expect(isDisabled(null)).toBe(false);
    expect(isDisabled(undefined)).toBe(false);
  });

  it("registerUnavailableRoutes legt je Eintrag eine 501-Route an", async () => {
    const { default: Fastify } = await import("fastify");
    const app = Fastify();
    registerUnavailableRoutes(app, "Test-Dienst", UNAVAILABLE_ROUTES.push);
    const res = await app.inject({ method: "GET", url: "/api/push" });
    expect(res.statusCode).toBe(501);
    expect(res.json()).toEqual({ error: "Test-Dienst ist nicht eingerichtet" });
    await app.close();
  });

  it("die App antwortet für abgeschaltete Dienste 501, nie 404", async () => {
    const dir = await mkdtemp(join(tmpdir(), "disabled-"));
    const db = new HubDatabase(join(dir, "hub.db"));
    const store = new EventStore(dir);
    const registry = new AdapterRegistry();
    const sessions = createSessionManager({ db, events: store, adapters: registry, workers: new ProcessRunner() });
    const tokens = new TokenService(db);
    const app = await createHubApp(hubAppDeps({ db, session: sessions, tokens, registry, store, auth: { tokens, enforceTailnetIdentity: false } }));
    try {
      const headers = { authorization: `Bearer ${tokens.issue("t").token}` };
      for (const [method, url] of [["GET", "/api/push"], ["GET", "/api/desktop"], ["GET", "/api/media"], ["GET", "/api/player"], ["POST", "/api/player/source"], ["POST", "/api/local-files/bytes"], ["GET", "/api/attachments/x"]] as const) {
        const res = await app.inject({ method, url, headers });
        expect(res.statusCode, `${method} ${url}`).toBe(501);
        expect(res.json()).toMatchObject({ error: expect.stringContaining("nicht eingerichtet") });
      }
    } finally {
      await app.close();
      await sessions.shutdown();
      db.close();
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });
});
