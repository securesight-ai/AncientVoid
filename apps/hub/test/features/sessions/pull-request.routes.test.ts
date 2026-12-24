import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { basicFeatures, PULL_REQUEST_NOT_MEASURED, PullRequestState, type Adapter, type PullRequestState as PrState } from "@ancientvoid/contracts";
import { HubDatabase } from "../../../src/composition/db.ts";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { ProcessRunner } from "@ancientvoid/workers";
import { createHubApp } from "../../../src/composition/app.ts";
import { createSessionManager } from "../../support/session-manager.ts";
import type { SessionsService as SessionManager } from "../../../src/features/sessions/application/sessions-service.ts";
import { TokenService } from "../../../src/features/identity/infrastructure/tokens.ts";
import { hubAppDeps } from "../../support/hub-app-deps.ts";
import { failedPullRequest, SessionSampler } from "../../../src/features/sessions/application/session-samples.ts";

const OPEN: PrState = { outcome: "open", number: 7, title: "PR 7", error: null, ci: "green", measuredAt: "2026-12-24T12:00:00.000Z" };
type Row = { id: string; pullRequest: unknown };

/** EPIC-P123 T123.3 / ADR-0163 (AC-P123-3): `pullRequest` an Liste und Detail; ein hängender Forge-Client hält die Liste nicht auf. */
describe("hub route — PR-Zustand an der Session", () => {
  let dir: string;
  let app: FastifyInstance;
  let plain: FastifyInstance;
  let sessions: SessionManager;
  let token: string;
  let first = "";
  /** Der Attrappen-Forge: jede Messung hängt, bis der Test sie löst. */
  const open = new Map<string, { resolve: (state: PrState) => void; reject: (err: unknown) => void }>();
  const asked: string[] = [];
  let refreshes = 0;
  let clock = Date.parse("2026-12-24T12:00:00.000Z");

  async function call(url: string) {
    const res = await app.inject({ method: "GET", url, headers: { authorization: `Bearer ${token}` } });
    return { status: res.statusCode, body: res.json() as unknown };
  }
  const flush = () => new Promise<void>((resolve) => setImmediate(resolve));

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "ancientvoid-pull-request-routes-"));
    const adapter: Adapter = {
      id: "claudish",
      version: "0.0.1",
      capabilities: () => ({ reasoning: false, tools: false, cost: false, steer: true, usage: false, nativeDiscovery: "none", nativeResume: "native", features: basicFeatures() }),
      async start(_spec, ctx) {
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
    const db = new HubDatabase(":memory:");
    const registry = new AdapterRegistry();
    registry.register("claudish", () => adapter);
    sessions = createSessionManager({ db, events: new EventStore(dir), adapters: registry, workers: new ProcessRunner() });
    const tokens = new TokenService(db);
    token = tokens.issue("test-device").token;
    const pullRequests = new SessionSampler({
      sessions: () => sessions.list(),
      workdirOf: (id) => sessions.workdirOf(id),
      initial: PULL_REQUEST_NOT_MEASURED,
      now: () => new Date(clock),
      failed: failedPullRequest,
      measure: (record) =>
        new Promise<PrState>((resolve, reject) => {
          asked.push(record.id);
          open.set(record.id, { resolve, reject });
        }),
    });
    const originalRefresh = pullRequests.refresh.bind(pullRequests);
    pullRequests.refresh = () => { refreshes += 1; originalRefresh(); };
    app = await createHubApp(hubAppDeps({ db, session: sessions, tokens, registry, pullRequests, auth: { tokens, enforceTailnetIdentity: false } }));
    const res = await app.inject({ method: "POST", url: "/api/sessions", headers: { authorization: `Bearer ${token}` }, payload: { adapter: "claudish", project: "/tmp" } });
    expect(res.statusCode).toBe(201);
    first = (res.json() as Row).id;
    plain = await createHubApp(hubAppDeps({ db: new HubDatabase(":memory:"), session: sessions, tokens, registry, auth: { tokens, enforceTailnetIdentity: false } }));
  });

  afterAll(async () => {
    await sessions.shutdown();
    await Promise.all([app.close(), plain.close()]);
    await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });

  it("die Liste antwortet sofort, während der Forge hängt: noch nicht gemessen, ohne Fehlergrund", async () => {
    const before = refreshes;
    const list = await call("/api/sessions");
    expect(list.status).toBe(200);
    expect(refreshes).toBe(before + 1);
    expect(((list.body as Row[]).find((row) => row.id === first))?.pullRequest).toEqual(PULL_REQUEST_NOT_MEASURED);
    await flush();
    expect(asked).toEqual([first]);
  });

  it("nach der Messung tragen Liste und Detail denselben Wert", async () => {
    open.get(first)?.resolve(OPEN);
    await flush();
    const row = (await call("/api/sessions")).body as Row[];
    expect(PullRequestState.parse(row.find((candidate) => candidate.id === first)?.pullRequest)).toEqual(OPEN);
    expect(PullRequestState.parse(((await call(`/api/sessions/${first}`)).body as Row).pullRequest)).toEqual(OPEN);
  });

  it("hängt der nächste Abruf: die Liste antwortet sofort mit dem letzten Wert samt Alter, nach dem Abbruch mit seiner Fehlerklasse", async () => {
    clock += 60_000;
    const list = await call("/api/sessions");
    expect(list.status).toBe(200);
    expect(PullRequestState.parse(((list.body as Row[]).find((row) => row.id === first))?.pullRequest)).toEqual(OPEN);
    await flush();
    expect(asked).toEqual([first, first]);
    open.get(first)?.reject(Object.assign(new Error("Zeitlimit"), { killed: true }));
    await flush();
    const stale = PullRequestState.parse(((await call("/api/sessions")).body as Row[]).find((row) => row.id === first)?.pullRequest);
    expect(stale).toEqual({ ...OPEN, error: "timeout" });
  });

  it("ohne vorgegebenen Sampler steht das Feld in Vertragsform, nie fehlt es", async () => {
    const res = await plain.inject({ method: "GET", url: "/api/sessions", headers: { authorization: `Bearer ${token}` } });
    const rows = res.json() as Row[];
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) expect(PullRequestState.safeParse(row.pullRequest).success, row.id).toBe(true);
  });
});
