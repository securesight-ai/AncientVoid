import { describe, expect, it, beforeAll, afterAll } from "vitest";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { HubDatabase } from "../../../src/composition/db.ts";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { CheckoutUnusableError } from "../../../src/features/workspace/index.ts";
import { defaultAutomationsIo } from "../../../src/features/automations/index.ts";
import { AutomationService, type AutomationLauncher, type AutomationPrechecker } from "../../../src/features/automations/index.ts";
import type { ActionDefinition } from "@ancientvoid/contracts";
import { ProcessRunner } from "@ancientvoid/workers";
import { createHubApp } from "../../../src/composition/app.ts";
import { operationOf } from "../../../src/composition/policy-operations.ts";
import { createHubAutomationService, mapLaunchFailure } from "../../../src/features/automations/index.ts";
import { createSessionManager } from "../../../../../apps/hub/test/support/session-manager.ts";
import { TokenService } from "../../../src/features/identity/infrastructure/tokens.ts";
import { hubAppDeps } from "../../support/hub-app-deps.ts";

/**
 * EPIC-P41 T41.4: Routen + Policy — Agenten dürfen die Liste sehen (read),
 * aber Verwaltung und Run-now gehören Mensch und Flotte (ADR-0064). Neue
 * Definition beginnt deaktiviert; Run-now dispatcht über den Launcher.
 */

const PROMPT = "Tageszusammenfassung fahren.";
const sha = (s: string): string => createHash("sha256").update(s).digest("hex");

describe("automations routes and policy (EPIC-P41 T41.4)", () => {
  it("the policy table owns the endpoints — manage/run-now are not read", () => {
    expect(operationOf("POST", "/api/automations", {})).toBe("automations.manage");
    expect(operationOf("POST", "/api/automations/abc/run-now", {})).toBe("automations.runNow");
    expect(operationOf("PATCH", "/api/automations/abc", {})).toBe("automations.manage");
    expect(operationOf("POST", "/api/automations/abc/enable", {})).toBe("automations.manage");
    expect(operationOf("POST", "/api/automations/abc/resolve", {})).toBe("automations.manage");
  });

  it("launch failures keep their separate reasons instead of collapsing into one", () => {
    expect(mapLaunchFailure("In diesem Arbeitsverzeichnis läuft bereits eine andere AncientVoid-Session.")).toBe("lease");
    expect(mapLaunchFailure("Budget überschritten")).toBe("quota");
    expect(mapLaunchFailure("policy: not allowed")).toBe("auth");
    expect(mapLaunchFailure("adapter offline")).toBe("host_down");
  });

  let dir: string;
  let app: FastifyInstance;
  let agentToken: string;
  let humanToken: string;
  const launched: { claimKey: string; kind: string; promptText: string | null }[] = [];

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "ancientvoid-automations-"));
    const db = new HubDatabase(":memory:");
    const store = new EventStore(dir);
    const sessions = createSessionManager({
                                          db: db,
                                          events: store,
                                          adapters: new AdapterRegistry(),
                                          workers: new ProcessRunner(),
                                        });
    const tokens = new TokenService(db);
    agentToken = tokens.issue("agent:audit").token;
    humanToken = tokens.issue("test-device").token;
    const launcher: AutomationLauncher = {
      async launch(_definition, promptText, claimKey, kind) {
        launched.push({ claimKey, kind, promptText });
        if (promptText?.startsWith("UNSICHER")) return { ok: false, reason: "host_down", uncertain: true, detail: "Verbindung während des Starts verloren" };
        return { ok: true, sessionId: `sess-${launched.length}` };
      },
    };
    const prechecker: AutomationPrechecker = { async run() { return null; } };
    const automations = new AutomationService({ io: defaultAutomationsIo(), root: join(dir, "automations"), hostId: "host-test", launcher, prechecker });
    app = await createHubApp(hubAppDeps({ db,  session: sessions, tokens, registry: new AdapterRegistry(), auth: { tokens, enforceTailnetIdentity: false }, store, dataDir: dir, automations }));
    await app.listen({ port: 0, host: "127.0.0.1" });
  });

  afterAll(async () => {
    await app.close().catch(() => undefined);
    await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });

  const definition = {
    id: "aut-test",
    label: "Test-Automation",
    generation: 1,
    enabled: false,
    hostId: "host-test",
    schedule: { kind: "cron", cron: "0 8 * * *", timezone: "UTC" },
    target: { kind: "session", harness: "pi", workdir: "worktree", project: "/tmp", promptBlobSha256: sha(PROMPT) },
    grant: { maxParallel: 1, missedGraceMs: 0 },
    createdAtUtc: "2026-01-05T10:00:00.000Z",
  };

  it("an agent may list but not create, run-now, or enable", async () => {
    const agent = { authorization: `Bearer ${agentToken}` };
    expect((await app.inject({ method: "GET", url: "/api/automations", headers: agent })).statusCode).toBe(200);
    expect((await app.inject({ method: "POST", url: "/api/automations", headers: agent, payload: { definition, promptText: PROMPT } })).statusCode).toBe(403);
    expect((await app.inject({ method: "POST", url: "/api/automations/any-id/run-now", headers: agent })).statusCode).toBe(403);
    expect((await app.inject({ method: "POST", url: "/api/automations/any-id/resolve", headers: agent, payload: { claimKey: "k", note: "n" } })).statusCode).toBe(403);
  });

  it("a human creates (starts disabled), enables, and runs now through the launcher with the blob text", async () => {
    const human = { authorization: `Bearer ${humanToken}` };
    const created = await app.inject({ method: "POST", url: "/api/automations", headers: human, payload: { definition, promptText: PROMPT } });
    expect(created.statusCode).toBe(201);
    const body = created.json();
    expect(body.enabled).toBe(false);
    const id = body.id as string;

    expect((await app.inject({ method: "POST", url: `/api/automations/${id}/enable`, headers: human, payload: { enabled: true, generation: 1 } })).statusCode).toBe(200);
    const runNow = await app.inject({ method: "POST", url: `/api/automations/${id}/run-now`, headers: human, payload: { generation: 1 } });
    expect(runNow.statusCode).toBe(202);
    expect(runNow.json().operationId).toBeTruthy(); // eigene UUID-Operation (ADR-0065); der Claim wird nicht abgewartet
    await expect.poll(async () => {
      const h = await app.inject({ method: "GET", url: `/api/automations/${id}/history`, headers: human });
      return h.json().history[0]?.state;
    }).toBe("dispatched");
    expect(launched.at(-1)!.kind).toBe("run_now");
    expect(launched.at(-1)!.promptText).toBe(PROMPT);

    const history = await app.inject({ method: "GET", url: `/api/automations/${id}/history`, headers: human });
    expect(history.statusCode).toBe(200);
    expect(history.json().history[0].state).toBe("dispatched");
  });

  it("an unknown run template fails loud without creating a definition", async () => {
    const human = { authorization: `Bearer ${humanToken}` };
    const res = await app.inject({ method: "POST", url: "/api/automations", headers: human, payload: { definition: { ...definition, target: { kind: "run", templateId: "tpl-1" } } } });
    expect(res.statusCode).toBe(400);
  });

  it("unknown ids and mismatched blobs fail loud, never silently", async () => {
    const human = { authorization: `Bearer ${humanToken}` };
    expect((await app.inject({ method: "POST", url: "/api/automations/nope/run-now", headers: human })).statusCode).toBe(404);
    const res = await app.inject({ method: "POST", url: "/api/automations", headers: human, payload: { definition, promptText: "anderer Text" } });
    expect(res.statusCode).toBe(400);
  });

  it("ADR-0072: a human abandons an unclear start without a reference; anything else is refused", async () => {
    const human = { authorization: `Bearer ${humanToken}` };
    const text = "UNSICHER starten";
    const unsure = { ...definition, id: "aut-unsure", target: { ...definition.target, promptBlobSha256: sha(text) } };
    expect((await app.inject({ method: "POST", url: "/api/automations", headers: human, payload: { definition: unsure, promptText: text } })).statusCode).toBe(201);
    const claimKey = (await app.inject({ method: "POST", url: "/api/automations/aut-unsure/run-now", headers: human, payload: { generation: 1 } })).json().claimKey as string;
    const history = async (id: string) => (await app.inject({ method: "GET", url: `/api/automations/${id}/history`, headers: human })).json().history as { claimKey: string; state: string; outcome?: string; detail?: string }[];
    await expect.poll(async () => (await history("aut-unsure"))[0]?.state).toBe("unknown");

    const resolve = (id: string, payload: unknown) => app.inject({ method: "POST", url: `/api/automations/${id}/resolve`, headers: human, payload: payload as object });
    expect((await resolve("aut-unsure", { claimKey })).statusCode).toBe(400);
    expect((await resolve("aut-unsure", { claimKey, note: "   " })).statusCode).toBe(400);
    expect((await resolve("aut-unsure", { claimKey: "nope", note: "x" })).statusCode).toBe(404);
    const dispatched = (await history("aut-test")).find((h) => h.state === "dispatched")!;
    expect((await resolve("aut-test", { claimKey: dispatched.claimKey, note: "x" })).statusCode).toBe(409);

    const ok = await resolve("aut-unsure", { claimKey, note: "Hub-Log geprüft, nichts gestartet" });
    expect(ok.statusCode).toBe(200);
    expect(ok.json()).toMatchObject({ claimKey, state: "settled", outcome: "abandoned", detail: "manuell aufgegeben: Hub-Log geprüft, nichts gestartet" });
    expect((await history("aut-unsure"))[0]).toMatchObject({ state: "settled", outcome: "abandoned" });
    expect((await resolve("aut-unsure", { claimKey, note: "nochmal" })).statusCode).toBe(409);
  });
});

describe("session target against an unusable checkout (BUG-0362)", () => {
  it("a start refused before the spawn is recorded as skipped — never as unknown", async () => {
    const dir = await mkdtemp(join(tmpdir(), "ancientvoid-automations-bare-"));
    const project = join(dir, "repo");
    await mkdir(project);
    const sessions = {
      create: async () => {
        throw new CheckoutUnusableError(project);
      },
      get: () => undefined,
    } as unknown as Parameters<typeof createHubAutomationService>[0]["sessions"];
    const service = createHubAutomationService({ io: defaultAutomationsIo(), dataDir: dir, hostId: "host-test", sessions, projectRoots: [dir] });
    service.create(
      {
        id: "aut-bare", label: "Bare", generation: 1, enabled: false, hostId: "host-test",
        schedule: { kind: "cron", cron: "0 3 * * *", timezone: "UTC" },
        target: { kind: "session", harness: "pi", workdir: "worktree", project, promptBlobSha256: sha(PROMPT) },
        grant: { maxParallel: 1, missedGraceMs: 0 },
        createdAtUtc: "2026-01-05T10:00:00.000Z",
      },
      PROMPT,
    );
    service.setEnabled("aut-bare", true, 1);
    await service.runNow("aut-bare", 1);
    await service.tick();
    expect(service.history("aut-bare")[0]).toMatchObject({ state: "skipped", reason: "host_down", detail: expect.stringContaining("benutzbaren Arbeitsbaum") });
    await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });
});

describe("script targets (ADR-0080)", () => {
  let dir: string;
  let app: FastifyInstance;
  let service: AutomationService;
  let humanToken: string;
  let project: string;

  // Konfigurierte Aktionen wie in hub.config.json — echte Prozesse, kein Fake (K1).
  const ACTIONS: ActionDefinition[] = [
    { id: "ok-script", label: "OK", kind: "tool", argv: ["true"], params: {}, readOnly: true, timeoutMs: 5_000, longRunning: false },
    { id: "fail-script", label: "Fail", kind: "tool", argv: ["false"], params: {}, readOnly: true, timeoutMs: 5_000, longRunning: false },
    { id: "slow-script", label: "Slow", kind: "tool", argv: ["sleep", "5"], params: {}, readOnly: true, timeoutMs: 300, longRunning: false },
  ];

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "ancientvoid-automations-script-"));
    project = join(dir, "proj");
    await mkdir(project, { recursive: true });
    const db = new HubDatabase(":memory:");
    const store = new EventStore(dir);
    const sessions = createSessionManager({
                                          db: db,
                                          events: store,
                                          adapters: new AdapterRegistry(),
                                          workers: new ProcessRunner(),
                                        });
    const tokens = new TokenService(db);
    humanToken = tokens.issue("test-device").token;
    service = createHubAutomationService({ io: defaultAutomationsIo(), dataDir: dir, hostId: "host-test", sessions, projectRoots: [dir], actions: ACTIONS });
    app = await createHubApp(hubAppDeps({ db,  session: sessions, tokens, registry: new AdapterRegistry(), auth: { tokens, enforceTailnetIdentity: false }, store, dataDir: dir, projectRoots: [dir], actions: ACTIONS, automations: service }));
    await app.listen({ port: 0, host: "127.0.0.1" });
  });

  afterAll(async () => {
    await app.close().catch(() => undefined);
    await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });

  const scriptDefinition = (id: string, actionId: string) => ({
    id, label: `Skript ${id}`, generation: 1, enabled: false, hostId: "host-test",
    schedule: { kind: "cron", cron: "0 3 * * *", timezone: "UTC" },
    target: { kind: "script", project, actionId },
    grant: { maxParallel: 1, missedGraceMs: 0 },
    createdAtUtc: "2026-01-05T10:00:00.000Z",
  });
  const history = async (id: string) =>
    (await app.inject({ method: "GET", url: `/api/automations/${id}/history`, headers: { authorization: `Bearer ${humanToken}` } }))
      .json().history as { claimKey: string; state: string; outcome?: string; detail?: string }[];

  it("rejects an unknown script action loudly at creation, never at run time only", async () => {
    const res = await app.inject({ method: "POST", url: "/api/automations", headers: { authorization: `Bearer ${humanToken}` }, payload: { definition: scriptDefinition("aut-script-unknown", "gibt-es-nicht") } });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toContain("gibt-es-nicht");
  });

  it("lists the registered actions of a project and refuses paths outside projectRoots", async () => {
    const ok = await app.inject({ method: "GET", url: `/api/automations/actions?project=${encodeURIComponent(project)}`, headers: { authorization: `Bearer ${humanToken}` } });
    expect(ok.statusCode).toBe(200);
    const ids = (ok.json().actions as { id: string }[]).map((a) => a.id);
    expect(ids).toContain("ok-script");
    expect(ids).toContain("git-status"); // BUILTIN-Aktionen gehören dazu
    expect(new Set(ids).size).toBe(ids.length); // dedupliziert nach id
    const outside = await app.inject({ method: "GET", url: `/api/automations/actions?project=${encodeURIComponent("/definitely/outside")}`, headers: { authorization: `Bearer ${humanToken}` } });
    expect(outside.statusCode).toBe(422);
  });

  it("run-now dispatches the script and settles succeeded through the outcome mirror", async () => {
    expect((await app.inject({ method: "POST", url: "/api/automations", headers: { authorization: `Bearer ${humanToken}` }, payload: { definition: scriptDefinition("aut-script-ok", "ok-script") } })).statusCode).toBe(201);
    expect((await app.inject({ method: "POST", url: "/api/automations/aut-script-ok/run-now", headers: { authorization: `Bearer ${humanToken}` }, payload: { generation: 1 } })).statusCode).toBe(202);
    await expect.poll(async () => (await history("aut-script-ok"))[0]?.state).toBe("dispatched");
    await service.tick();
    expect((await history("aut-script-ok"))[0]).toMatchObject({ state: "settled", outcome: "succeeded" });
  });

  it("a failing exit code settles failed, a timeout settles timeout — separate outcomes, one claim each", async () => {
    expect((await app.inject({ method: "POST", url: "/api/automations", headers: { authorization: `Bearer ${humanToken}` }, payload: { definition: scriptDefinition("aut-script-fail", "fail-script") } })).statusCode).toBe(201);
    expect((await app.inject({ method: "POST", url: "/api/automations/aut-script-fail/run-now", headers: { authorization: `Bearer ${humanToken}` }, payload: { generation: 1 } })).statusCode).toBe(202);
    await expect.poll(async () => (await history("aut-script-fail"))[0]?.state).toBe("dispatched");
    await service.tick();
    expect((await history("aut-script-fail"))[0]).toMatchObject({ state: "settled", outcome: "failed" });

    expect((await app.inject({ method: "POST", url: "/api/automations", headers: { authorization: `Bearer ${humanToken}` }, payload: { definition: scriptDefinition("aut-script-slow", "slow-script") } })).statusCode).toBe(201);
    expect((await app.inject({ method: "POST", url: "/api/automations/aut-script-slow/run-now", headers: { authorization: `Bearer ${humanToken}` }, payload: { generation: 1 } })).statusCode).toBe(202);
    await expect.poll(async () => (await history("aut-script-slow"))[0]?.state).toBe("dispatched");
    await service.tick();
    expect((await history("aut-script-slow"))[0]).toMatchObject({ state: "settled", outcome: "timeout" });
  });

  it("after a hub restart the mirror is empty: a dispatched script claim becomes unknown, never guessed (K7)", async () => {
    expect((await app.inject({ method: "POST", url: "/api/automations", headers: { authorization: `Bearer ${humanToken}` }, payload: { definition: scriptDefinition("aut-script-restart", "ok-script") } })).statusCode).toBe(201);
    expect((await app.inject({ method: "POST", url: "/api/automations/aut-script-restart/run-now", headers: { authorization: `Bearer ${humanToken}` }, payload: { generation: 1 } })).statusCode).toBe(202);
    await expect.poll(async () => (await history("aut-script-restart"))[0]?.state).toBe("dispatched");
    const claimKey = (await history("aut-script-restart"))[0]!.claimKey;

    // „Neustart": neuer Service über dasselbe dataDir — der Ergebnis-Spiegel ist leer.
    const db2 = new HubDatabase(":memory:");
    const store2 = new EventStore(dir);
    const sessions2 = createSessionManager({
                                           db: db2,
                                           events: store2,
                                           adapters: new AdapterRegistry(),
                                           workers: new ProcessRunner(),
                                         });
    const restarted = createHubAutomationService({ io: defaultAutomationsIo(), dataDir: dir, hostId: "host-test", sessions: sessions2, projectRoots: [dir], actions: ACTIONS });
    await restarted.tick();
    const claim = restarted.history("aut-script-restart").find((c) => c.claimKey === claimKey)!;
    expect(claim.state).toBe("unknown");
    expect(claim.detail).toContain("Neustart");
  });
});
