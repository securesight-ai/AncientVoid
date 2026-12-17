import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { mkdirSync, writeFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import type { SessionsService as SessionManager } from "../../../src/features/sessions/application/sessions-service.ts";
import { HubDatabase } from "../../../src/composition/db.ts";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { DarkFactory } from "../../../src/composition/dark-factory.ts";
import { defaultAutomationsIo } from "../../../src/features/automations/index.ts";
import { AutomationService } from "../../../src/features/automations/index.ts";
import { isFleetRoutable, type AutomationDefinition } from "@ancientvoid/contracts";
import { ProcessRunner } from "@ancientvoid/workers";
import { createHubApp } from "../../../src/composition/app.ts";
import { operationOf } from "../../../src/composition/policy-operations.ts";
import { createHubAutomationService } from "../../../src/features/automations/index.ts";
import { createSessionManager } from "../../../../../apps/hub/test/support/session-manager.ts";
import { TokenService } from "../../../src/features/identity/infrastructure/tokens.ts";
import { hubAppDeps } from "../../support/hub-app-deps.ts";


/** EPIC-P91 T91.4 / AC-P91-3 und -4 (ADR-0129 §5): Automationsziel „loop“, Akteur `automation`, Menschen-Pflicht. */
const loopDefinition = (project: string, id = "aut-dark"): AutomationDefinition => ({
  id,
  label: "Bugs nachts",
  generation: 1,
  enabled: false,
  hostId: "host-test",
  schedule: { kind: "event", event: "bug_created", timezone: "UTC" },
  target: { kind: "loop", loop: "ralph-hub", mode: "dark", project, command: "agent -p {prompt}", maxTurns: 5 },
  grant: { maxParallel: 1, missedGraceMs: 0 },
  precheckDeadlineMs: 60_000,
  createdAtUtc: "2026-01-05T10:00:00.000Z",
});

describe("jeder Loop-Start über HTTP ist loops.start", () => {
  it.each([
    [{ loop: { id: "ralph-hub" } }],
    [{ adapter: "loop:ralph-hub" }],
    [{ adapter: "pi", args: { loop: { mode: "dark" } } }],
  ])("%j", (body) => {
    expect(operationOf("POST", "/api/sessions", body)).toBe("loops.start");
  });

  it("ein normaler Sessionstart bleibt sessions.create", () => {
    expect(operationOf("POST", "/api/sessions", { adapter: "pi", args: { skill: "x" } })).toBe("sessions.create");
    expect(operationOf("POST", "/api/sessions", undefined)).toBe("sessions.create");
  });
});

describe("Routen: Dark-Automationen verwaltet nur ein Mensch", () => {
  let dir: string;
  let app: FastifyInstance;
  const auth: Record<string, { authorization: string }> = {};

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "av-hub-dark-"));
    writeFileSync(join(dir, "hub.config.json"), JSON.stringify({ darkFactory: { enabled: false } }));
    const db = new HubDatabase(":memory:");
    const store = new EventStore(dir);
    const sessions = createSessionManager({
                                          db: db,
                                          events: store,
                                          adapters: new AdapterRegistry(),
                                          workers: new ProcessRunner(),
                                        });
    const tokens = new TokenService(db);
    for (const [name, label] of [["human", "handy"], ["fleet", "fleet:home"], ["agent", "agent:mcp"], ["automation", "automation:x"]] as const) auth[name] = { authorization: `Bearer ${tokens.issue(label).token}` };
    const automations = new AutomationService({ io: defaultAutomationsIo(), root: join(dir, "automations"), hostId: "host-test", launcher: { launch: async () => ({ ok: true }) }, prechecker: { run: async () => null } });
    const darkFactory = new DarkFactory({ root: join(dir, "dark"), configPath: join(dir, "hub.config.json"), sessionState: () => "alive" });
    app = await createHubApp(hubAppDeps({ db,  session: sessions, tokens, registry: new AdapterRegistry(), auth: { tokens, enforceTailnetIdentity: false }, store, dataDir: dir, automations, darkFactory }));
  });
  afterAll(async () => {
    await app.close().catch(() => undefined);
    await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });

  const call = async (who: string, method: "GET" | "POST" | "PATCH", url: string, payload?: object) => (await app.inject({ method, url, headers: auth[who]!, ...(payload ? { payload } : {}) })).statusCode;

  it("anlegen, ändern, aktivieren, ausführen, aufgeben, abschalten: Mensch ja, Flotte und Agent nein", async () => {
    const definition = loopDefinition(dir);
    const requests = (): Array<["POST" | "PATCH", string, object]> => [
      ["POST", "/api/automations", { definition }],
      ["PATCH", "/api/automations/aut-dark", { definition: { ...definition, label: "x" } }],
      ["POST", "/api/automations/aut-dark/enable", { enabled: true, generation: 1 }],
      ["POST", "/api/automations/aut-dark/run-now", { generation: 1 }],
      ["POST", "/api/automations/aut-dark/resolve", { claimKey: "k", note: "n" }],
      ["POST", "/api/automations/aut-dark/enable", { enabled: false }],
    ];
    for (const who of ["fleet", "agent"]) for (const [method, url, payload] of requests()) expect(await call(who, method, url, payload), `${who} ${method} ${url}`).toBe(403);
    expect(await call("human", "POST", "/api/automations", { definition })).toBe(201);
    expect(await call("human", "POST", "/api/automations/aut-dark/enable", { enabled: true, generation: 1 })).toBe(200);
    expect(await call("human", "POST", "/api/automations/aut-dark/enable", { enabled: false })).toBe(200);
  });

  it("die Flotte erreicht Automationen nicht (ADR-0017) — sonst bräuchte Ziel „loop“ eine eigene Menschen-Prüfung (ADR-0129)", () => {
    for (const path of ["/api/automations", "/api/automations/x", "/api/automations/x/enable", "/api/automations/x/run-now"]) expect(isFleetRoutable(path), path).toBe(false);
  });

  it("Flotte und Agent starten über keinen Weg einen Loop", async () => {
    for (const who of ["fleet", "agent"]) {
      for (const payload of [{ adapter: "loop:ralph-hub", project: dir }, { adapter: "pi", project: dir, args: { loop: { mode: "dark" } } }]) {
        expect(await call(who, "POST", "/api/sessions", payload), `${who} ${JSON.stringify(payload)}`).toBe(403);
      }
    }
  });

  it("ein Token mit dem Label automation darf über HTTP nichts, auch nicht lesen", async () => {
    expect(await call("automation", "GET", "/api/sessions")).toBe(403);
    expect(await call("automation", "GET", "/api/dark-factory")).toBe(403);
    expect(await call("automation", "POST", "/api/sessions", { adapter: "loop:ralph-hub", project: dir })).toBe(403);
  });

  it("GET /api/dark-factory zeigt Not-Aus, Limits und Historie", async () => {
    const res = await app.inject({ method: "GET", url: "/api/dark-factory", headers: auth.human! });
    expect(res.json()).toMatchObject({ enabled: false, error: null, limits: { maxRunsPerDay: 3 }, today: { runs: 0, merges: 0 }, runs: [], triggerErrors: {} });
  });
});

describe("Dispatch des Ziels „loop“", () => {
  let dir: string;
  let project: string;
  let created: Array<{ spec: Record<string, unknown>; actor: string }>;
  let status: string;
  let dead: boolean;
  let dark: DarkFactory;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "av-hub-dark-launch-"));
    project = join(dir, "repo");
    mkdirSync(project);
    created = [];
    status = "working";
    dead = false;
  });

  const config = (darkFactory: object) => writeFileSync(join(dir, "hub.config.json"), JSON.stringify({ darkFactory }));
  /** Echter Dienst und echte Bremsen; der SessionManager ist eine Aufzeichnung. */
  async function fire(target: "event" | "session" = "event", defined = false) {
    dark = new DarkFactory({ root: join(dir, "dark"), configPath: join(dir, "hub.config.json"), sessionState: () => (dead ? "dead" : "alive") });
    const sessions = {
      create: async (spec: Record<string, unknown>, actor: string) => {
        created.push({ spec, actor });
        const id = `s${created.length}`;
        // Wie der echte Connector: Zulassung im Start; abgelehnt heißt Status „error“.
        const verdict = await dark.gateFor(id).admit({ project, target: "BUG-0007" });
        return { id, status: verdict.ok ? status : "error" };
      },
      get: () => undefined,
    } as unknown as SessionManager;
    const service = createHubAutomationService({ io: defaultAutomationsIo(), dataDir: dir, hostId: "host-test", sessions, projectRoots: [dir], darkFactory: dark });
    const definition = target === "event"
      ? (defined ? { ...loopDefinition(project), target: { ...loopDefinition(project).target, defined: true } as AutomationDefinition["target"] } : loopDefinition(project))
      : { ...loopDefinition(project), schedule: { kind: "cron" as const, cron: "0 1 * * *", timezone: "UTC" }, target: { kind: "session" as const, harness: "loop:ralph-hub", project, workdir: "direct" as const, promptBlobSha256: "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08" } };
    service.create(definition, target === "session" ? "test" : undefined);
    service.setEnabled("aut-dark", true, 1);
    const claim = target === "event" ? await service.fireEvent("aut-dark", { target: "BUG-0007", goal: "Bug beheben." }) : await service.runNow("aut-dark", 1);
    return { service, claim: claim! };
  }

  it("Allowlist-Projekt: genau ralph-hub in dark, Actor automation:<claim>; Ergebnis aus dem Dark-Lauf", async () => {
    config({ enabled: true, projects: [project] });
    const { service, claim } = await fire();
    expect(claim).toMatchObject({ state: "dispatched", sessionId: "s1" });
    expect(created).toEqual([{
      actor: "automation:aut-dark:1:event:BUG-0007",
      spec: { adapter: "loop:ralph-hub", project, prompt: "Bug beheben.", args: { loop: { project, goal: "Bug beheben.", mode: "dark", options: { target: "BUG-0007", command: "agent -p {prompt}", maxTurns: "5" } } } },
    }]);
    await service.tick();
    expect(service.history("aut-dark")[0]).toMatchObject({ state: "dispatched" });
    dark.gateFor("s1").settle({ result: "merged", prUrl: "https://github.test/o/r/pull/1" });
    await service.tick();
    expect(service.history("aut-dark")[0]).toMatchObject({ state: "settled", outcome: "succeeded" });
  });

  it("A2: eine Automation mit defined: true setzt die Bestätigung des Startvertrags als \"true\"", async () => {
    config({ enabled: true, projects: [project] });
    await fire("event", true);
    expect(created[0]!.spec).toMatchObject({ args: { loop: { options: { defined: "true" } } } });
  });

  it("ein toter Lauf wird als fehlgeschlagen abgerechnet", async () => {
    config({ enabled: true, projects: [project] });
    const { service } = await fire();
    dead = true;
    await service.tick();
    expect(service.history("aut-dark")[0]).toMatchObject({ state: "settled", outcome: "failed" });
  });

  it.each([
    ["Projekt nicht in der Allowlist", { enabled: true, projects: [] }, "auth"],
    ["Not-Aus", { enabled: false, projects: ["PROJECT"] }, "dark_off"],
    ["Tageslimit", { enabled: true, projects: ["PROJECT"], maxRunsPerDay: 0 }, "dark_limit"],
  ])("Skip ohne Session: %s", async (_name, settings, reason) => {
    config({ ...settings, projects: settings.projects.map(() => project) });
    const { claim } = await fire();
    expect(claim).toMatchObject({ state: "skipped", reason });
    expect(created).toEqual([]);
  });

  it("ein Session-Ziel startet nie einen Loop", async () => {
    config({ enabled: true, projects: [project] });
    const { claim } = await fire("session");
    expect(claim).toMatchObject({ state: "skipped", reason: "auth" });
    expect(created).toEqual([]);
  });
});
