import { describe, expect, it, beforeAll, afterAll } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { SESSION_RULES, SESSION_RULES_VERSION, sessionRulesSettingsPath as URL_PATH } from "@ancientvoid/contracts";
import type { SessionsService as SessionManager } from "../../../src/features/sessions/application/sessions-service.ts";
import { HubDatabase } from "../../../src/composition/db.ts";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { SettingsStore } from "../../../src/features/sessions/infrastructure/settings-store.ts";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { ProcessRunner } from "@ancientvoid/workers";
import { createHubApp } from "../../../src/composition/app.ts";
import { createSessionManager } from "../../support/session-manager.ts";
import { TokenService } from "../../../src/features/identity/infrastructure/tokens.ts";
import { hubAppDeps } from "../../support/hub-app-deps.ts";


/** EPIC-P114: GET/PUT /api/settings/session-rules — Speicher, Validierung, Policy (ADR-0153). */
describe("session-rules settings routes", () => {
  let dir: string;
  let app: FastifyInstance;
  let sessions: SessionManager;
  let tokens: TokenService;
  let human: string;
  let agent: string;

  async function call(method: "GET" | "PUT", url: string, token: string, payload?: unknown) {
    const res = await app.inject({ method, url, headers: { authorization: `Bearer ${token}` }, ...(payload !== undefined ? { payload: payload as object } : {}) });
    return { status: res.statusCode, body: res.json() as Record<string, unknown> };
  }

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "ancientvoid-session-rules-routes-"));
    const db = new HubDatabase(":memory:");
    tokens = new TokenService(db);
    const registry = new AdapterRegistry();
    sessions = createSessionManager({
                                    db: db,
                                    events: new EventStore(dir),
                                    adapters: registry,
                                    workers: new ProcessRunner(),
                                    sessionRules: { enabled: true, settings: new SettingsStore(db) },
                                  });
    app = await createHubApp(hubAppDeps({ session: sessions,
      db, tokens,
      registry,
      auth: { tokens, enforceTailnetIdentity: false },
    }));
    human = tokens.issue("pixel").token;
    agent = tokens.issue("agent:mcp").token;
  });

  afterAll(async () => {
    await sessions.shutdown();
    await app.close();
    await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });

  it("GET nennt Schalter, Wortlaut und Projekte; PUT speichert (AC-P114-5)", async () => {
    expect(await call("GET", URL_PATH, human)).toEqual({ status: 200, body: { enabled: true, version: SESSION_RULES_VERSION, rules: [...SESSION_RULES], projects: {}, invalid: [] } });
    const projects = { "/p": { enabled: true, path: "docs/stand.md" } };
    expect((await call("PUT", URL_PATH, human, { projects })).body.projects).toEqual(projects);
    expect((await call("GET", URL_PATH, human)).body.projects).toEqual(projects);
  });

  it("PUT lehnt Pfade aus dem Projekt heraus ab und lässt den Stand stehen", async () => {
    const before = (await call("GET", URL_PATH, human)).body.projects;
    for (const path of ["../x.md", "/etc/passwd", ".git/config", "a b"]) {
      expect((await call("PUT", URL_PATH, human, { projects: { "/p": { enabled: true, path } } })).status, path).toBe(400);
    }
    expect((await call("GET", URL_PATH, human)).body.projects).toEqual(before);
  });

  it("ein Agent darf die Einstellung nicht ändern", async () => {
    expect((await call("PUT", URL_PATH, agent, { projects: {} })).status).toBe(403);
  });
});
