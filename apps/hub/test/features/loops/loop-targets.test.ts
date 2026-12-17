import { createApprovalService } from "../../../src/features/approvals/index.ts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { LoopConnector, LoopTarget } from "@ancientvoid/contracts";
import type { SessionsService as SessionManager } from "../../../src/features/sessions/application/sessions-service.ts";
import { HubDatabase } from "../../../src/composition/db.ts";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { LoopRegistry, loopAsAdapter } from "../../../src/features/loops/index.ts";
import { createAdapter as createDummy } from "@ancientvoid/adapter-dummy";
import { createLoopConnector } from "@ancientvoid/loop-ralph-hub";
import { ProcessRunner } from "@ancientvoid/workers";
import type { FastifyInstance } from "fastify";
import { createHubApp } from "../../../src/composition/app.ts";
import { createSessionManager } from "../../../../../apps/hub/test/support/session-manager.ts";
import { TokenService } from "../../../src/features/identity/infrastructure/tokens.ts";
import { hubAppDeps } from "../../support/hub-app-deps.ts";


/** ADR-0142: die Ziele eines Loops im Projekt — gelesen, nicht getippt. Lesend für jeden Leser. */
describe("GET /api/loops/:id/targets (ADR-0142)", () => {
  let dir: string;
  let project: string;
  let app: FastifyInstance;
  let sessions: SessionManager;
  let human: string;
  let agent: string;
  const fixed: LoopTarget[] = [{ id: "EPIC-P1", kind: "epic", label: "EPIC-P1 — fest", path: "epics/EPIC-P1-x.md" }];
  const listing: LoopConnector = {
    id: "listing",
    version: "0.0.0",
    capabilities: () => ({ agents: "external", intake: ["issues"], modes: ["ruhig"], riskyModes: [], orchestrators: [], controls: [], gates: [], asks: "none", options: [] }),
    async start(spec, ctx) {
      return { sessionId: ctx.sessionId, meta: { project: spec.project } };
    },
    async control() {
      return { ok: false };
    },
    async status() {
      return { state: "healthy" };
    },
    async stop() {},
    async listTargets() {
      return fixed;
    },
  };

  async function call(url: string, token: string) {
    const res = await app.inject({ method: "GET", url, headers: { authorization: `Bearer ${token}` } });
    return { status: res.statusCode, body: res.json() as never as Record<string, unknown> & unknown[] };
  }

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "ancientvoid-loop-targets-"));
    project = join(dir, "projekt");
    // Ein Projekt mit einem Epic (einer offenen Aufgabe) und einem ADR — so wie es ein echtes Repo trägt.
    await mkdir(join(project, "epics"), { recursive: true });
    await mkdir(join(project, "docs", "adr"), { recursive: true });
    await writeFile(join(project, "epics", "EPIC-P1-eins.md"), "# EPIC-P1 — Eins\n\n- [ ] **T1.1** Erste Aufgabe\n");
    await writeFile(join(project, "docs", "adr", "0001-eins.md"), "# ADR-0001 — Eins\n");
    const db = new HubDatabase(":memory:");
    const registry = new AdapterRegistry();
    registry.register("dummy", createDummy, { eventsPerSecond: 1, autoStopAfterEvents: 0 });
    const tokens = new TokenService(db);
    const loops = new LoopRegistry();
    loops.register(listing);
    // Der echte Connector liest das Projekt: Epics mit Aufgaben, Bugs, ADRs, PRD (ADR-0142).
    const ralph = createLoopConnector({ stateDir: ".ralph" });
    loops.register(ralph);
    registry.register(`loop:${listing.id}`, () => loopAsAdapter(listing, { stateDir: join(dir, "loops") }));
    registry.register(`loop:${ralph.id}`, () => loopAsAdapter(ralph, { stateDir: join(dir, "loops") }));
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
    agent = tokens.issue("agent:mcp").token;
  });

  afterEach(async () => {
    await sessions.shutdown();
    await app.close();
    await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });

  it("listet die Ziele aus dem Projekt — für Menschen und Agenten (lesen), ralph-hub liest Epics, Bugs, ADRs, Aufgaben", async () => {
    const ralph = await call(`/api/loops/ralph-hub/targets?project=${encodeURIComponent(project)}`, agent);
    expect(ralph.status).toBe(200);
    expect(ralph.body).toEqual([
      { id: "EPIC-P1", kind: "epic", label: "EPIC-P1 — Eins", path: "epics/EPIC-P1-eins.md" },
      { id: "T1.1", kind: "task", label: "EPIC-P1: Erste Aufgabe", path: "epics/EPIC-P1-eins.md", done: false },
      { id: "ADR-0001", kind: "adr", label: "ADR-0001 — Eins", path: "docs/adr/0001-eins.md" },
    ]);
    const listing = await call(`/api/loops/listing/targets?project=${encodeURIComponent(project)}`, human);
    expect(listing).toEqual({ status: 200, body: fixed });
  });

  it("BUG-0335: eine Loop-Session ohne Prompt-Text heißt nach ihrem Ziel — dem Dokumenttitel, sonst Kennung und Loop", async () => {
    const start = (body: Record<string, unknown>) => app.inject({ method: "POST", url: "/api/sessions", headers: { authorization: `Bearer ${human}` }, payload: body as object }).then((r) => ({ status: r.statusCode, body: r.json() as Record<string, unknown> }));
    const loop = (options: Record<string, string>) => ({ id: "ralph-hub", options: { command: "true", maxTurns: "1", ...options } });
    const epic = await start({ project, loop: loop({ target: "EPIC-P1" }) });
    expect(epic.status).toBe(201);
    expect(epic.body.title).toBe("EPIC-P1 — Eins");
    expect((await start({ project, loop: loop({ target: "T1.1" }) })).body.title).toBe("EPIC-P1: Erste Aufgabe");
    expect((await start({ project, loop: loop({ target: "export-csv" }) })).body.title).toBe("export-csv · ralph-hub");
    // Mit Auftragstext bleibt die erste Zeile der Name — und ein ausdrücklicher Titel gewinnt immer.
    expect((await start({ project, prompt: "Baue den Export", loop: loop({ target: "export-csv" }) })).body.title).toBe("Baue den Export");
    expect((await start({ project, title: "Mein Name", loop: loop({ target: "EPIC-P1" }) })).body.title).toBe("Mein Name");
  });

  it("ein Loop ohne Liste, ein unbekannter Loop, ein Pfad außerhalb der Wurzeln und ein fehlendes Projekt: laut", async () => {
    // Ein Loop ohne Liste sagt es — hier der nicht angebundene Katalogeintrag (kein Connector geladen).
    const ohne = await call(`/api/loops/aspark-factory/targets?project=${encodeURIComponent(project)}`, human);
    expect(ohne.status).toBe(404);
    const unbekannt = await call(`/api/loops/gibt-es-nicht/targets?project=${encodeURIComponent(project)}`, human);
    expect(unbekannt).toMatchObject({ status: 404, body: { error: "unbekannter Loop" } });
    const draußen = await call(`/api/loops/ralph-hub/targets?project=${encodeURIComponent(tmpdir())}`, human);
    expect(draußen.status).toBe(422);
    expect(String(draußen.body.error)).toContain("projectRoots");
    const leer = await call("/api/loops/ralph-hub/targets", human);
    expect(leer).toMatchObject({ status: 400, body: { error: "project fehlt" } });
  });
});
