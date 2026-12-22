import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { HubDatabase } from "../../../src/composition/db.ts";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { basicFeatures, type Adapter, type SessionSpec, type SteerInput } from "@ancientvoid/contracts";
import { ProcessRunner } from "@ancientvoid/workers";
import { createHubApp } from "../../../src/composition/app.ts";
import { SqliteSessionRepository } from "../../../src/features/sessions/infrastructure/sqlite-session-repository.ts";
import { createSessionManager } from "../../support/session-manager.ts";
import { TokenService } from "../../../src/features/identity/infrastructure/tokens.ts";
import { hubAppDeps } from "../../support/hub-app-deps.ts";

/** EPIC-P122 / ADR-0158: die Effort-Stufe — Start, configure, Katalogprüfung, Journal. */
describe("hub — Effort-Stufe (ADR-0158)", () => {
  let dir: string;
  let app: FastifyInstance;
  let token: string;
  let db: HubDatabase;
  const steered: SteerInput[] = [];
  const started: SessionSpec[] = [];

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "ancientvoid-effort-"));
    const adapter: Adapter = {
      id: "stufig",
      version: "0.0.1",
      capabilities: () => ({
        reasoning: false, tools: false, cost: false, steer: true, usage: false, nativeDiscovery: "none", nativeResume: "none",
        features: basicFeatures({ modelChoice: "start", modelSwitch: true, effortChoice: true }),
      }),
      async models() {
        return [
          { id: "gross", efforts: ["low", "high", "max"] },
          { id: "klein", efforts: ["low"] },
          { id: "ohne" },
        ];
      },
      async start(spec, ctx) {
        started.push(spec);
        return { sessionId: ctx.sessionId };
      },
      async steer(_h, input) {
        steered.push(input);
        return { ok: true };
      },
      async status() {
        return { state: "healthy" };
      },
      async stop() {},
    };
    const plain: Adapter = { ...adapter, id: "schlicht", capabilities: () => ({ ...adapter.capabilities(), features: basicFeatures({ modelChoice: "start" }) }) };
    db = new HubDatabase(":memory:");
    const registry = new AdapterRegistry();
    registry.register("stufig", () => adapter);
    registry.register("schlicht", () => plain);
    const sessions = createSessionManager({ db, events: new EventStore(dir), adapters: registry, workers: new ProcessRunner(), dailyCapUsd: null, reportingSinks: [], observability: {} });
    const tokens = new TokenService(db);
    token = tokens.issue("test-device").token;
    app = await createHubApp(hubAppDeps({ db, session: sessions, tokens, registry, auth: { tokens, enforceTailnetIdentity: false } }));
  });

  afterAll(async () => {
    await app.close().catch(() => undefined);
    await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });

  const call = (method: "POST" | "GET", url: string, payload?: Record<string, unknown>) =>
    app.inject({ method, url, headers: { authorization: `Bearer ${token}` }, ...(payload !== undefined ? { payload } : {}) });
  const create = (extra: Record<string, unknown>) => call("POST", "/api/sessions", { adapter: "stufig", project: "/tmp", ...extra });

  it("Start mit Stufe: Record trägt sie, der Adapter bekommt sie in args", async () => {
    const res = await create({ model: "gross", args: { effort: "high" } });
    expect(res.statusCode).toBe(201);
    expect((res.json() as { effort: string }).effort).toBe("high");
    expect((started.at(-1)?.args as { effort?: string }).effort).toBe("high");
  });

  it("AC-P122-3: eine Stufe, die das Modell nicht kennt, startet nichts", async () => {
    const before = started.length;
    const res = await create({ model: "klein", args: { effort: "max" } });
    expect(res.statusCode).toBeGreaterThanOrEqual(400);
    expect(JSON.stringify(res.json())).toMatch(/kennt die Effort-Stufe/);
    expect(started.length).toBe(before);
    const none = await create({ model: "ohne", args: { effort: "low" } });
    expect(none.statusCode).toBeGreaterThanOrEqual(400);
  });

  it("ein Adapter ohne effortChoice lehnt jede Stufe ab; ohne Stufe ist der Record null", async () => {
    const res = await call("POST", "/api/sessions", { adapter: "schlicht", project: "/tmp", args: { effort: "low" } });
    expect(res.statusCode).toBeGreaterThanOrEqual(400);
    const plain = await create({});
    expect((plain.json() as { effort: string | null }).effort).toBeNull();
  });

  it("die Stufe überlebt in der Datenbank (K7): gelesen aus der Nebentabelle, gelöscht mit null und mit der Session", async () => {
    const { id } = (await create({ model: "gross", args: { effort: "low" } })).json() as { id: string };
    const repo = new SqliteSessionRepository(db);
    expect(repo.get(id)?.effort).toBe("low");
    expect(repo.list().find((r) => r.id === id)?.effort).toBe("low");
    await call("POST", `/api/sessions/${id}/steer`, { kind: "configure", effort: null });
    expect(repo.get(id)?.effort).toBeNull();
    expect(db.prepare("SELECT COUNT(*) AS n FROM session_efforts WHERE session_id = ?").get(id)).toEqual({ n: 0 });
    await call("POST", `/api/sessions/${id}/steer`, { kind: "configure", effort: "max" });
    repo.purgeSidecars(id);
    expect(db.prepare("SELECT COUNT(*) AS n FROM session_efforts WHERE session_id = ?").get(id)).toEqual({ n: 0 });
  });

  it("configure: Stufe setzen, gegen das Modell prüfen, mit null zurücksetzen, im Journal festhalten", async () => {
    const { id } = (await create({ model: "gross" })).json() as { id: string };
    const ok = await call("POST", `/api/sessions/${id}/steer`, { kind: "configure", effort: "max" });
    expect(ok.statusCode).toBe(200);
    expect(steered.at(-1)).toEqual({ kind: "configure", effort: "max" });
    expect(((await call("GET", `/api/sessions/${id}`)).json() as { effort: string }).effort).toBe("max");

    const falsch = await call("POST", `/api/sessions/${id}/steer`, { kind: "configure", effort: "xhigh" });
    expect(falsch.statusCode).toBeGreaterThanOrEqual(400);
    expect(((await call("GET", `/api/sessions/${id}`)).json() as { effort: string }).effort).toBe("max");

    // Modellwechsel auf ein Modell, das die Stufe nicht kennt, wird abgelehnt, solange sie steht.
    const wechsel = await call("POST", `/api/sessions/${id}/steer`, { kind: "configure", model: "klein" });
    expect(wechsel.statusCode).toBeGreaterThanOrEqual(400);
    const beides = await call("POST", `/api/sessions/${id}/steer`, { kind: "configure", model: "klein", effort: "low" });
    expect(beides.statusCode).toBe(200);

    const zurueck = await call("POST", `/api/sessions/${id}/steer`, { kind: "configure", effort: null });
    expect(zurueck.statusCode).toBe(200);
    expect(((await call("GET", `/api/sessions/${id}`)).json() as { effort: string | null }).effort).toBeNull();
  });
});
