import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { basicFeatures, WorkState, WORK_STATE_NOT_MEASURED, type Adapter } from "@ancientvoid/contracts";
import { HubDatabase } from "../../../src/composition/db.ts";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { ProcessRunner } from "@ancientvoid/workers";
import { createHubApp } from "../../../src/composition/app.ts";
import { createSessionManager } from "../../support/session-manager.ts";
import type { SessionsService as SessionManager } from "../../../src/features/sessions/application/sessions-service.ts";
import { TokenService } from "../../../src/features/identity/infrastructure/tokens.ts";
import { hubAppDeps } from "../../support/hub-app-deps.ts";
import type { WorkStateLookup } from "../../../src/features/sessions/application/session-work-states.ts";

const MEASURED: WorkState = { outcome: "measured", reason: null, changedFiles: 3, changedTruncated: false, ahead: 1, behind: 0, base: "main", staleError: null, measuredAt: "2026-12-24T12:00:00.000Z" };
/** Antwortzeile der Liste und der Detailroute, soweit dieser Test sie liest. */
type Row = { id: string; workState: unknown };

/** EPIC-P123 T123.2 / ADR-0160 (AC-P123-1, 11): `GET /api/sessions` trägt den Arbeitsstand und wartet auf keine Messung. */
describe("hub route — Arbeitsstand an der Session", () => {
  let dir: string;
  let app: FastifyInstance;
  let plain: FastifyInstance;
  let sessions: SessionManager;
  let registry: AdapterRegistry;
  let tokens: TokenService;
  let token: string;
  let refreshes = 0;
  let first = "";

  async function call(url: string, target: FastifyInstance = app) {
    const res = await target.inject({ method: "GET", url, headers: { authorization: `Bearer ${token}` } });
    return { status: res.statusCode, body: res.json() as unknown };
  }

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "ancientvoid-work-state-routes-"));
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
    registry = new AdapterRegistry();
    registry.register("claudish", () => adapter);
    sessions = createSessionManager({ db, events: new EventStore(dir), adapters: registry, workers: new ProcessRunner() });
    tokens = new TokenService(db);
    token = tokens.issue("test-device").token;
    // Ein Leser, dessen Messung nie eintrifft: Die Liste muss trotzdem sofort antworten.
    const workStates: WorkStateLookup = { get: (id) => (id === first ? MEASURED : WORK_STATE_NOT_MEASURED), refresh: () => { refreshes += 1; } };
    app = await createHubApp(hubAppDeps({ db, session: sessions, tokens, registry, workStates, auth: { tokens, enforceTailnetIdentity: false } }));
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

  it("die Liste trägt den Arbeitsstand je Session und stößt die Messung an, ohne auf sie zu warten", async () => {
    const before = refreshes;
    const list = await call("/api/sessions");
    expect(list.status).toBe(200);
    const row = (list.body as Row[]).find((candidate) => candidate.id === first);
    expect(row === undefined ? null : WorkState.parse(row.workState)).toEqual(MEASURED);
    expect(refreshes).toBe(before + 1);
  });

  it("die Detailroute trägt denselben Stand", async () => {
    const detail = (await call(`/api/sessions/${first}`)).body as Row;
    expect(WorkState.parse(detail.workState)).toEqual(MEASURED);
  });

  it("ohne vorgegebenen Leser misst die Verdrahtung mit Git: das Feld steht in Vertragsform, nie fehlt es", async () => {
    const rows = (await call("/api/sessions", plain)).body as Row[];
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) expect(WorkState.safeParse(row.workState).success, row.id).toBe(true);
  });
});
