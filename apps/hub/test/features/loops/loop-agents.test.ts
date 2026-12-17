import { createApprovalService } from "../../../src/features/approvals/index.ts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { basicFeatures, type Adapter, type LoopCapabilities, type LoopConnector, type LoopStartSpec } from "@ancientvoid/contracts";
import type { SessionsService as SessionManager } from "../../../src/features/sessions/application/sessions-service.ts";
import { HubDatabase } from "../../../src/composition/db.ts";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { LoopRegistry, loopAsAdapter, loopAgents } from "../../../src/features/loops/index.ts";
import { createAdapter as createDummy } from "@ancientvoid/adapter-dummy";
import { ProcessRunner } from "@ancientvoid/workers";
import type { FastifyInstance } from "fastify";
import { createHubApp } from "../../../src/composition/app.ts";
import { createSessionManager } from "../../../../../apps/hub/test/support/session-manager.ts";
import { TokenService } from "../../../src/features/identity/infrastructure/tokens.ts";
import { hubAppDeps } from "../../support/hub-app-deps.ts";


/**
 * EPIC-P88 T88.8a / ADR-0140: Die Agenten hub-getriebener Loops kommen aus dem Katalog des Hubs —
 * Adapter mit erklärter Standardform stehen zur Wahl, der Hub setzt die Wahl in den Befehl um.
 * Aufbau wie main.ts: dieselbe Agentenquelle für Katalog (assertStartable) und Start (loopAsAdapter).
 */
describe("loops: Standard-Agenten statt Freitext (ADR-0140)", () => {
  let dir: string;
  let app: FastifyInstance;
  let sessions: SessionManager;
  let human: string;
  const seen: LoopStartSpec[] = [];

  const cursor: Adapter = {
    id: "cursor",
    version: "0.0.0",
    capabilities: () => ({
      reasoning: false,
      tools: false,
      cost: false,
      steer: false,
      usage: false,
      nativeDiscovery: "none",
      nativeResume: "none",
      features: basicFeatures({ modelChoice: "start" }),
      headless: { argv: ["/stand-in/cursor-agent", "-p", "--trust", "--force", "--", "{prompt}"], model: ["--model", "{model}"] },
    }),
    async start(_spec, ctx) {
      return { sessionId: ctx.sessionId };
    },
    async steer() {
      return { ok: false };
    },
    async status() {
      return { state: "healthy" };
    },
    async stop() {},
  };
  const caps: LoopCapabilities = {
    agents: "hub",
    intake: ["prompt", "backlog"],
    modes: ["goal-gate"],
    riskyModes: [],
    orchestrators: [],
    controls: ["pause", "resume"],
    gates: ["verify"],
    asks: "none",
    options: [
      { key: "target", label: "Ziel (Epic, Bug oder neuer Kurzname)", kind: "text", required: true },
      { key: "command", label: "Agenten-Befehl (Prompt als {prompt} oder letztes Argument)", kind: "text", required: true },
    ],
  };
  const hubLoop: LoopConnector = {
    id: "hub-loop",
    version: "0.0.0",
    capabilities: () => caps,
    async start(spec) {
      seen.push(spec);
      return { sessionId: "x" };
    },
    async control() {
      return { ok: true };
    },
    async status() {
      return { state: "healthy" };
    },
    async stop() {},
  };

  async function call(method: "GET" | "POST", url: string, payload?: unknown) {
    const res = await app.inject({ method, url, headers: { authorization: `Bearer ${human}` }, ...(payload !== undefined ? { payload: payload as object } : {}) });
    return { status: res.statusCode, body: res.json() as never as Record<string, unknown> & unknown[] };
  }

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "ancientvoid-loop-agents-"));
    seen.length = 0;
    const db = new HubDatabase(":memory:");
    const registry = new AdapterRegistry();
    registry.register("dummy", createDummy, { eventsPerSecond: 1, autoStopAfterEvents: 0 });
    registry.register("cursor", () => cursor);
    const tokens = new TokenService(db);
    // Wie main.ts: eine Agentenquelle für den Katalog und für den Start.
    const loops = new LoopRegistry(() => loopAgents(registry));
    loops.register(hubLoop);
    registry.register(`loop:${hubLoop.id}`, () => loopAsAdapter(hubLoop, { stateDir: join(dir, "loops"), agents: () => loopAgents(registry) }));
    const approvals = createApprovalService(db);
    sessions = createSessionManager({
      db,
      events: new EventStore(dir),
      adapters: registry,
      workers: new ProcessRunner(),
      toolPermissions: { approvals, timeoutMs: 60_000 },
    });
    app = await createHubApp(hubAppDeps({ db,  session: sessions, tokens, registry, approvals, loops, auth: { tokens, enforceTailnetIdentity: false }, projectRoots: [dir] }));
    human = tokens.issue("pixel").token;
  });

  afterEach(async () => {
    await sessions.shutdown();
    await app.close();
    await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });

  it("GET /api/loops: der Loop bietet „agent“ aus dem Katalog und „model“; der Befehl ist nur ohne Agent Pflicht", async () => {
    const res = await call("GET", "/api/loops");
    const loop = (res.body as unknown as { id: string; capabilities: LoopCapabilities }[]).find((l) => l.id === "hub-loop");
    expect(loop?.capabilities.options.map((o) => o.key)).toEqual(["target", "agent", "model", "command"]);
    expect(loop?.capabilities.options.find((o) => o.key === "agent")?.choices).toEqual([
      { value: "cursor", label: "cursor" },
      { value: "", label: "Eigener Befehl (unten)" },
    ]);
    expect(loop?.capabilities.options.find((o) => o.key === "command")).toMatchObject({ required: false, requiredUnless: "agent" });
  });

  it("Start mit Agent und Modell: der Hub setzt beide in den Befehl um — der Loop sieht nur den Befehl", async () => {
    const res = await call("POST", "/api/sessions", { project: dir, loop: { id: "hub-loop", options: { target: "T1", agent: "cursor", model: "claude-sonnet-5" } } });
    expect(res.status).toBe(201);
    expect(seen[0]?.options).toEqual({ target: "T1", agent: "cursor", model: "claude-sonnet-5", command: "/stand-in/cursor-agent -p --trust --force --model claude-sonnet-5 -- {prompt}" });
  });

  it("ohne Modell bleibt es die Standardform; ein eigener Befehl gewinnt", async () => {
    expect((await call("POST", "/api/sessions", { project: dir, loop: { id: "hub-loop", options: { target: "T1", agent: "cursor" } } })).status).toBe(201);
    expect(seen.at(-1)?.options.command).toBe("/stand-in/cursor-agent -p --trust --force -- {prompt}");
    expect((await call("POST", "/api/sessions", { project: dir, loop: { id: "hub-loop", options: { target: "T1", agent: "cursor", command: "claude -p {prompt}" } } })).status).toBe(201);
    expect(seen.at(-1)?.options.command).toBe("claude -p {prompt}");
  });

  it("laut abgelehnt: Agent ohne Standardform, Agent außerhalb des Katalogs, weder Agent noch Befehl", async () => {
    const deepseek = await call("POST", "/api/sessions", { project: dir, loop: { id: "hub-loop", options: { target: "T1", agent: "deepseek" } } });
    expect(deepseek.status).toBe(422);
    expect(String(deepseek.body.error)).toMatch(/keinen Wert „deepseek“/);
    const dummy = await call("POST", "/api/sessions", { project: dir, loop: { id: "hub-loop", options: { target: "T1", agent: "dummy" } } });
    expect(dummy.status).toBe(422);
    expect(String(dummy.body.error)).toMatch(/Option „Agent“ hat keinen Wert „dummy“/);
    const nichts = await call("POST", "/api/sessions", { project: dir, loop: { id: "hub-loop", options: { target: "T1" } } });
    expect(nichts.status).toBe(422);
    expect(String(nichts.body.error)).toMatch(/Option „Agenten-Befehl/);
    expect(seen).toHaveLength(0);
    expect(sessions.list()).toHaveLength(0);
  });
});
