import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setImmediate as nextTick } from "node:timers/promises";
import type { FastifyInstance } from "fastify";
import { PULL_REQUEST_NOT_MEASURED, SessionStand, WORK_STATE_NOT_MEASURED, type PullRequestState as PrState, type WorkState } from "@ancientvoid/contracts";
import { createAdapter as createDummy } from "@ancientvoid/adapter-dummy";
import { HubDatabase } from "../../../src/composition/db.ts";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { ProcessRunner } from "@ancientvoid/workers";
import { createHubApp } from "../../../src/composition/app.ts";
import { createSessionManager } from "../../support/session-manager.ts";
import type { SessionsService as SessionManager } from "../../../src/features/sessions/application/sessions-service.ts";
import { TokenService } from "../../../src/features/identity/infrastructure/tokens.ts";
import { hubAppDeps } from "../../support/hub-app-deps.ts";
import { failedPullRequest, failedWorkState, SessionSampler } from "../../../src/features/sessions/application/session-samples.ts";
import { waitFor } from "./activity-register.support.ts";

const T = "2026-12-24T12:00:00.000Z";
const CI_RED: PrState = { outcome: "open", number: 7, title: "PR 7", error: null, ci: "red", measuredAt: T };
const NO_PR: PrState = { outcome: "none", number: null, title: null, error: null, ci: null, measuredAt: T };
const TWO_AHEAD: WorkState = { outcome: "measured", reason: null, changedFiles: 0, changedTruncated: false, ahead: 2, behind: 0, base: "main", staleError: null, measuredAt: T };

type Row = { id: string; doneAt: string | null; stand: unknown };

/** EPIC-P123 T123.5 / ADR-0165 (AC-P123-1, AC-P123-5): `stand` an Liste und Detail, bei jedem Abruf aus den Fakten neu abgeleitet. */
describe("hub route — Etikett an der Session", () => {
  let dir: string;
  let app: FastifyInstance;
  let plain: FastifyInstance;
  let sessions: SessionManager;
  let token: string;
  let first = "";
  let prState: PrState = CI_RED;
  let gitState: WorkState = WORK_STATE_NOT_MEASURED;
  /** Der Sampler misst je Session höchstens alle 30 s; die Uhr stellen, statt warten. */
  let clock = Date.parse(T);

  async function call(method: "GET" | "POST", url: string, payload?: unknown) {
    const res = await app.inject({ method, url, headers: { authorization: `Bearer ${token}` }, ...(payload === undefined ? {} : { payload: payload as object }) });
    return { status: res.statusCode, body: res.json() as unknown };
  }
  /** Vier Runden:refresh stoßt an, die Messung kehrt zurück, der Sampler speichert, die Liste liest. */
  const flush = async () => {
    for (let i = 0; i < 4; i++) await nextTick();
  };
  async function row(): Promise<Row> {
    const res = await app.inject({ method: "GET", url: "/api/sessions", headers: { authorization: `Bearer ${token}` } });
    return (res.json() as Row[]).find((candidate) => candidate.id === first) as Row;
  }
  async function detail(): Promise<Row> {
    const res = await app.inject({ method: "GET", url: `/api/sessions/${first}`, headers: { authorization: `Bearer ${token}` } });
    return res.json() as Row;
  }

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "ancientvoid-stand-routes-"));
    const db = new HubDatabase(":memory:");
    const registry = new AdapterRegistry();
    // Ein Zug, der von selbst endet: die Session steht danach in Ruhe, das Etikett hängt allein an den Fakten.
    registry.register("dummy", createDummy, { eventsPerSecond: 1, autoStopAfterEvents: 1 });
    sessions = createSessionManager({ db, events: new EventStore(dir), adapters: registry, workers: new ProcessRunner() });
    const tokens = new TokenService(db);
    token = tokens.issue("test-device").token;
    const deps = { sessions: () => sessions.list(), workdirOf: (id: string) => sessions.workdirOf(id), now: () => new Date(clock) };
    const workStates = new SessionSampler({ ...deps, initial: WORK_STATE_NOT_MEASURED, measure: async () => gitState, failed: failedWorkState });
    const pullRequests = new SessionSampler({ ...deps, initial: PULL_REQUEST_NOT_MEASURED, measure: async () => prState, failed: failedPullRequest });
    app = await createHubApp(hubAppDeps({ db, session: sessions, tokens, registry, workStates, pullRequests, auth: { tokens, enforceTailnetIdentity: false } }));
    const res = await app.inject({ method: "POST", url: "/api/sessions", headers: { authorization: `Bearer ${token}` }, payload: { adapter: "dummy", project: dir } });
    expect(res.statusCode).toBe(201);
    first = (res.json() as Row).id;
    await waitFor(async () => sessions.get(first)?.status === "idle", "Zustand erreicht");
    plain = await createHubApp(hubAppDeps({ db: new HubDatabase(":memory:"), session: sessions, tokens, registry, auth: { tokens, enforceTailnetIdentity: false } }));
  });

  afterAll(async () => {
    await sessions.shutdown();
    await Promise.all([app.close(), plain.close()]);
    await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });

  it("bevor irgendetwas gemessen ist, bleibt es bei unbekannt aus Git, an Liste und Detail gleich", async () => {
    prState = PULL_REQUEST_NOT_MEASURED;
    gitState = WORK_STATE_NOT_MEASURED;
    await call("GET", "/api/sessions");
    await flush();
    const list = await row();
    expect(SessionStand.parse(list.stand)).toEqual({ group: "idle", label: "unknown", source: "git", measuredAt: null });
    expect((await detail()).stand).toEqual(list.stand);
  });

  it("ein offener PR mit roter CI: CI rot, aus dem Forge mit dem Zeitpunkt seiner Messung", async () => {
    prState = CI_RED;
    clock += 60_000;
    await call("GET", "/api/sessions");
    await flush();
    expect((await row()).stand).toEqual({ group: "blocked", label: "ci-red", source: "forge", measuredAt: T });
  });

  it("erledigt von Hand verdrängt CI rot und trägt den Zeitpunkt des Menschen", async () => {
    const set = await call("POST", `/api/sessions/${first}/done`, { done: true });
    expect(set.status).toBe(200);
    const current = await row();
    expect(current.doneAt).not.toBeNull();
    expect(current.stand).toEqual({ group: "done", label: "done", source: "human", measuredAt: current.doneAt });
    expect((await detail()).stand).toEqual(current.stand);
  });

  it("ein gemeldeter Hintergrundlauf gewinnt vor erledigt: arbeitet aus dem Register, ohne Zug", async () => {
    const report = await call("POST", `/api/sessions/${first}/activity`, { id: "job:gate", kind: "job", state: "running", label: "gate" });
    expect(report.status).toBe(200);
    expect((await row()).stand).toEqual({ group: "running", label: "working", source: "background", measuredAt: null });
    await call("POST", `/api/sessions/${first}/activity`, { id: "job:gate", kind: "job", state: "completed", label: "gate" });
  });

  it("erledigt aufheben von Hand; eigene Commits ohne PR heißen ohne PR aus Git", async () => {
    expect(sessions.get(first)?.status, "die Session ist nach dem Lauf wieder in Ruhe").toBe("idle");
    expect(sessions.openActivities(first)).toEqual([]);
    prState = NO_PR;
    gitState = TWO_AHEAD;
    const cleared = await call("POST", `/api/sessions/${first}/done`, { done: false });
    expect(cleared.status).toBe(200);
    clock += 60_000;
    await call("GET", "/api/sessions");
    await flush();
    expect((await row()).stand).toEqual({ group: "unfinished", label: "no-pr", source: "git", measuredAt: T });
  });

  it("ohne Sampler steht das Feld in Vertragsform, nie fehlt es", async () => {
    const res = await plain.inject({ method: "GET", url: "/api/sessions", headers: { authorization: `Bearer ${token}` } });
    for (const candidate of res.json() as Row[]) expect(SessionStand.safeParse(candidate.stand).success, candidate.id).toBe(true);
    const one = await plain.inject({ method: "GET", url: `/api/sessions/${first}`, headers: { authorization: `Bearer ${token}` } });
    expect(SessionStand.safeParse((one.json() as Row).stand).success).toBe(true);
  });
});
