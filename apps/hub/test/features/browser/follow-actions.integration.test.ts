import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ActionDefinition } from "@ancientvoid/contracts";
import type { SessionsService as SessionManager } from "../../../src/features/sessions/application/sessions-service.ts";
import { HubDatabase } from "../../../src/composition/db.ts";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { BrowserService } from "../../../src/features/browser/infrastructure/browser-service.ts";
import { createAdapter as createDummy } from "@ancientvoid/adapter-dummy";
import { ProcessRunner } from "@ancientvoid/workers";
import type { FastifyInstance } from "fastify";
import { createHubApp } from "../../../src/composition/app.ts";
import { createSessionManager } from "../../../../../apps/hub/test/support/session-manager.ts";
import { TokenService } from "../../../src/features/identity/infrastructure/tokens.ts";
import { hubAppDeps } from "../../support/hub-app-deps.ts";

/**
 * EPIC-P119 T119.6 (ADR-0156): die Composition bindet den ActionRunner an den Browser-Dienst.
 * Ohne diese Naht bliebe ein Port aus der Befehlsausgabe unerreichbar.
 */
describe("Browser folgt den Befehlen über die Composition", () => {
  let dir: string;
  let app: FastifyInstance;
  let sessions: SessionManager;
  let human: string;
  let sid: string;
  let runId: string | undefined;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "ancientvoid-follow-actions-"));
    const project = join(dir, "proj");
    await mkdir(project, { recursive: true });
    await writeFile(join(project, "a.txt"), "x");
    execFileSync("git", ["init", "-q", "-b", "main"], { cwd: project });
    execFileSync("git", ["add", "-A"], { cwd: project });
    execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", "commit", "-qm", "init"], { cwd: project });
    const db = new HubDatabase(":memory:");
    const registry = new AdapterRegistry();
    registry.register("dummy", createDummy, { eventsPerSecond: 1, autoStopAfterEvents: 0 });
    const tokens = new TokenService(db);
    sessions = createSessionManager({
      db,
      events: new EventStore(join(dir, "data")),
      adapters: registry,
      workers: new ProcessRunner(),
    });
    const browser = new BrowserService({ dataDir: join(dir, "data"), portsFor: async () => [], hubPort: 7373, launcher: async () => { throw new Error("Executable doesn't exist (Test)"); } });
    app = await createHubApp(hubAppDeps({
      db,
      session: sessions,
      tokens,
      registry,
      browser,
      auth: { tokens, enforceTailnetIdentity: false },
      projectRoots: [dir],
      dataDir: join(dir, "data"),
      actions: [ActionDefinition.parse({ id: "srv", label: "Frontend", kind: "tool", argv: ["sh", "-c", "echo Local: http://localhost:5173/; echo Hub: http://127.0.0.1:7373/; sleep 30"], longRunning: true })],
    }));
    human = tokens.issue("pixel").token;
    sid = (await sessions.create({ adapter: "dummy", project })).id;
  });

  afterEach(async () => {
    if (runId) await app.inject({ method: "POST", url: `/api/sessions/${sid}/actions/runs/${runId}/stop`, headers: { authorization: `Bearer ${human}` }, payload: {} }).catch(() => undefined);
    await sessions.shutdown();
    await app.close();
    await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });

  it("ein laufender Befehl öffnet seinen Loopback-Port, nicht den Hub-Port", async () => {
    const before = await app.inject({ method: "GET", url: `/api/sessions/${sid}/browser`, headers: { authorization: `Bearer ${human}` } });
    expect((before.json() as { allowedOrigins: string[] }).allowedOrigins).toEqual([]);
    const started = await app.inject({ method: "POST", url: `/api/sessions/${sid}/actions/srv`, headers: { authorization: `Bearer ${human}` }, payload: {} });
    expect(started.statusCode).toBe(202);
    runId = (started.json() as { id: string }).id;
    let output = "";
    for (let i = 0; i < 100 && !output.includes("5173"); i++) {
      await new Promise((r) => setTimeout(r, 50));
      output = ((await app.inject({ method: "GET", url: `/api/sessions/${sid}/actions/runs/${runId}`, headers: { authorization: `Bearer ${human}` } })).json() as { output: string }).output;
    }
    expect(output).toContain("http://localhost:5173/");
    const status = await app.inject({ method: "GET", url: `/api/sessions/${sid}/browser`, headers: { authorization: `Bearer ${human}` } });
    expect((status.json() as { allowedOrigins: string[] }).allowedOrigins).toEqual(["http://127.0.0.1:5173"]);
  });
});
