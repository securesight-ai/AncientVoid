import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SHELL_COMMAND_MAX_CHARS, ActionDefinition } from "@ancientvoid/contracts";
import type { SessionsService as SessionManager } from "../../../src/features/sessions/application/sessions-service.ts";
import { HubDatabase } from "../../../src/composition/db.ts";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { createAdapter as createDummy } from "@ancientvoid/adapter-dummy";
import { ProcessRunner } from "@ancientvoid/workers";
import type { FastifyInstance } from "fastify";
import { createHubApp } from "../../../src/composition/app.ts";
import { createSessionManager } from "../../../../../apps/hub/test/support/session-manager.ts";
import { TokenService } from "../../../src/features/identity/infrastructure/tokens.ts";
import { hubAppDeps } from "../../support/hub-app-deps.ts";


/** T7.6: code search, viewer and registered actions over HTTP. */
describe("code routes (T7.6)", () => {
  let dir: string;
  let project: string;
  let app: FastifyInstance;
  let sessions: SessionManager;
  let human: string;
  let agent: string;
  let tokens: TokenService;

  async function call(method: "GET" | "POST", url: string, token: string, payload?: unknown) {
    const res = await app.inject({ method, url, headers: { authorization: `Bearer ${token}` }, ...(payload !== undefined ? { payload: payload as object } : {}) });
    return { status: res.statusCode, body: res.json() as Record<string, unknown> };
  }

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "ancientvoid-code-routes-"));
    project = join(dir, "proj");
    await mkdir(join(project, "src"), { recursive: true });
    await writeFile(join(project, "src/app.ts"), "export function startServer(port: number) {\n  return port;\n}\n");
    await writeFile(join(project, "werkzeug.py"), "def lade_daten(pfad):\n    return pfad\n");
    execFileSync("git", ["init", "-q", "-b", "main"], { cwd: project });
    execFileSync("git", ["add", "-A"], { cwd: project });
    execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", "commit", "-qm", "init"], { cwd: project });
    const db = new HubDatabase(":memory:");
    const registry = new AdapterRegistry();
    registry.register("dummy", createDummy, { eventsPerSecond: 1, autoStopAfterEvents: 0 });
    tokens = new TokenService(db);
    sessions = createSessionManager({
                                    db: db,
                                    events: new EventStore(join(dir, "data")),
                                    adapters: registry,
                                    workers: new ProcessRunner(),
                                  });
    app = await createHubApp(hubAppDeps({ db,  session: sessions, tokens, registry, auth: { tokens, enforceTailnetIdentity: false }, projectRoots: [dir], dataDir: join(dir, "data"), actions: [ActionDefinition.parse({ id: "srv", label: "Server", kind: "tool", argv: ["sh", "-c", "sleep 30"], longRunning: true })] }));
    human = tokens.issue("pixel").token;
    agent = tokens.issue("agent:mcp").token;
  });

  afterEach(async () => {
    await sessions.shutdown();
    await app.close();
    await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });

  it("finds a function in .ts and .py with its line, and opens the file at that anchor", async () => {
    const s = await sessions.create({ adapter: "dummy", project });
    const ts = await call("GET", `/api/code/search?session=${s.id}&q=startServer&mode=symbol`, human);
    expect(ts.status).toBe(200);
    expect((ts.body.matches as unknown[])[0]).toMatchObject({ path: "src/app.ts", line: 1, kind: "definition" });
    expect(ts.body.identity).toMatchObject({ kind: "session", sessionId: s.id, branch: "main" });
    const py = await call("GET", `/api/code/search?project=${encodeURIComponent(project)}&q=lade_daten&mode=symbol`, agent);
    expect((py.body.matches as unknown[])[0]).toMatchObject({ path: "werkzeug.py", line: 1 });
    const file = await call("GET", `/api/code/file?session=${s.id}&path=werkzeug.py`, human);
    expect(file.body).toMatchObject({ path: "werkzeug.py", language: "python", lines: 2, changed: null });
  });

  it("refuses paths outside the workspace and projects outside projectRoots", async () => {
    const s = await sessions.create({ adapter: "dummy", project });
    expect((await call("GET", `/api/code/file?session=${s.id}&path=../../etc/passwd`, human)).status).toBe(404);
    expect((await call("GET", `/api/code/search?project=/etc&q=root`, human)).status).toBe(422);
    expect((await call("GET", `/api/code/search?session=${s.id}&q=a.b(&mode=symbol`, human)).status).toBe(422);
  });

  it("BUG-0191: ?sha= liefert den Blob der Revision, auch wenn die Datei gelöscht ist", async () => {
    await writeFile(join(project, "hist.txt"), "alt\n");
    execFileSync("git", ["-C", project, "add", "hist.txt"]);
    execFileSync("git", ["-C", project, "-c", "user.email=t@t", "-c", "user.name=t", "commit", "-qm", "hist add"]);
    const sha = execFileSync("git", ["-C", project, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();
    execFileSync("git", ["-C", project, "rm", "-q", "hist.txt"]);
    execFileSync("git", ["-C", project, "-c", "user.email=t@t", "-c", "user.name=t", "commit", "-qm", "hist del"]);
    const s = await sessions.create({ adapter: "dummy", project });
    expect((await call("GET", `/api/code/file?session=${s.id}&path=hist.txt`, human)).status).toBe(404);
    const hist = await call("GET", `/api/code/file?session=${s.id}&path=hist.txt&sha=${sha}`, human);
    expect(hist.status).toBe(200);
    expect(hist.body).toMatchObject({ path: "hist.txt", content: "alt\n" });
  });

  it("a human runs a registered action; an agent may list but not run it", async () => {
    const s = await sessions.create({ adapter: "dummy", project });
    const list = await call("GET", `/api/sessions/${s.id}/actions`, agent);
    expect((list.body.actions as { id: string }[]).map((a) => a.id)).toEqual(["srv", "git-status", "git-log", "git-diff-stat"]);
    expect((await call("POST", `/api/sessions/${s.id}/actions/git-status`, agent, {})).status).toBe(403);
    const started = await call("POST", `/api/sessions/${s.id}/actions/git-status`, human, {});
    expect(started.status).toBe(202);
    const runId = started.body.id as string;
    let run = started.body;
    for (let i = 0; i < 100 && run.status === "running"; i++) {
      await new Promise((r) => setTimeout(r, 50));
      run = (await call("GET", `/api/sessions/${s.id}/actions/runs/${runId}`, human)).body;
    }
    expect(run).toMatchObject({ status: "succeeded", exitCode: 0, actor: "pixel" });
    expect(run.output).toContain("## main");
    const events = await sessions.tail(s.id, 0);
    expect(events.find((e) => e.type === "tool_use" && (e.payload as { name?: string }).name === "aktion:git-status")).toBeTruthy();
    expect((await call("POST", `/api/sessions/${s.id}/actions/gibts-nicht`, human, {})).status).toBe(404);
  });

  it("a long-running command can be stopped by a human, not by an agent", async () => {
    const s = await sessions.create({ adapter: "dummy", project });
    const started = await call("POST", `/api/sessions/${s.id}/actions/srv`, human, {});
    expect(started.status).toBe(202);
    const runId = started.body.id as string;
    expect((await call("POST", `/api/sessions/${s.id}/actions/runs/${runId}/stop`, agent, {})).status).toBe(403);
    expect((await call("POST", `/api/sessions/${s.id}/actions/runs/${runId}/stop`, human, {})).status).toBe(202);
    let run = started.body;
    for (let i = 0; i < 100 && run.status === "running"; i++) {
      await new Promise((r) => setTimeout(r, 50));
      run = (await call("GET", `/api/sessions/${s.id}/actions/runs/${runId}`, human)).body;
    }
    expect(run.status).toBe("stopped");
    expect((await call("POST", `/api/sessions/${s.id}/actions/runs/${runId}/stop`, human, {})).status).toBe(409);
    expect((await call("POST", `/api/sessions/${s.id}/actions/runs/gibts-nicht/stop`, human, {})).status).toBe(404);
  });

  const runOf = async (session: string, runId: string) => (await call("GET", `/api/sessions/${session}/actions/runs/${runId}`, human)).body;
  const kind = (events: readonly { payload: { kind?: unknown } }[], name: string) => events.find((e) => e.payload.kind === name);

  it("EPIC-P126: ein Mensch tippt einen Befehl — er läuft im Arbeitsordner der Session, das Paar steht im Strom", async () => {
    const s = await sessions.create({ adapter: "dummy", project });
    const command = "echo hallo > datei.txt; pwd";
    const started = await call("POST", `/api/sessions/${s.id}/shell`, human, { command });
    expect(started.status).toBe(202);
    await expect.poll(async () => (await runOf(s.id, started.body.id as string)).status).toBe("succeeded");
    const workdir = sessions.workdirOf(s.id)!;
    expect(await runOf(s.id, started.body.id as string)).toMatchObject({ actionId: "shell", exitCode: 0, actor: "pixel" });
    expect((await runOf(s.id, started.body.id as string)).output).toContain(workdir);
    expect(existsSync(join(workdir, "datei.txt"))).toBe(true);
    const events = await sessions.tail(s.id, 0);
    expect(kind(events, "shell.run")).toMatchObject({ type: "tool_use", summary: `! ${command}`, payload: { name: "shell", input: { command, actor: "pixel" } } });
    expect(kind(events, "shell.result")).toMatchObject({ type: "tool_result", payload: { toolUseId: started.body.id, isError: false, status: "succeeded" } });
  });

  it.each(["agent:mcp", "bridge:x", "companion:kiosk", "display:wall", "reporter:job", "fleet:workstation"])("EPIC-P126: das Konto %s bekommt 403 und startet nichts", async (label) => {
    const s = await sessions.create({ adapter: "dummy", project });
    const refused = await call("POST", `/api/sessions/${s.id}/shell`, tokens.issue(label).token, { command: "echo hallo > datei.txt" });
    expect(refused.status).toBe(403);
    expect(existsSync(join(sessions.workdirOf(s.id)!, "datei.txt"))).toBe(false);
    expect(kind(await sessions.tail(s.id, 0), "shell.run")).toBeUndefined();
  });

  it("EPIC-P126: Grenzen — leer, zu lang, unbekannte Session, ein zweiter Befehl neben dem laufenden", async () => {
    const s = await sessions.create({ adapter: "dummy", project });
    expect((await call("POST", `/api/sessions/${s.id}/shell`, human, { command: "" })).status).toBe(400);
    expect((await call("POST", `/api/sessions/${s.id}/shell`, human, { command: "x".repeat(SHELL_COMMAND_MAX_CHARS + 1) })).status).toBe(400);
    // Ein NUL-Zeichen lässt `spawn` werfen, nachdem der Lauf angelegt ist — die Session bliebe gesperrt.
    expect((await call("POST", `/api/sessions/${s.id}/shell`, human, { command: "echo a\u0000b" })).status).toBe(400);
    expect((await call("POST", "/api/sessions/gibts-nicht/shell", human, { command: "echo hallo" })).status).toBe(404);
    const first = await call("POST", `/api/sessions/${s.id}/shell`, human, { command: "sleep 30" });
    expect(first.status).toBe(202);
    expect(await call("POST", `/api/sessions/${s.id}/shell`, human, { command: "echo zweiter" })).toMatchObject({ status: 409, body: { error: "„Befehl“ läuft schon — erst stoppen oder abwarten." } });
    expect((await call("POST", `/api/sessions/${s.id}/actions/runs/${first.body.id}/stop`, human, {})).status).toBe(202);
    await expect.poll(async () => (await runOf(s.id, first.body.id as string)).status).toBe("stopped");
  });

  it("EPIC-P126 (K5): große Ausgabe — das Ereignis bleibt unter 4 KB, der Lauf hält sie ganz", async () => {
    const s = await sessions.create({ adapter: "dummy", project });
    const started = await call("POST", `/api/sessions/${s.id}/shell`, human, { command: "head -c 20000 /dev/zero | tr '\\0' x" });
    await expect.poll(async () => (await runOf(s.id, started.body.id as string)).status).toBe("succeeded");
    expect((await runOf(s.id, started.body.id as string)).output).toHaveLength(20000);
    const result = kind(await sessions.tail(s.id, 0), "shell.result")!;
    expect(JSON.stringify(result.payload).length).toBeLessThan(4096);
  });
});
