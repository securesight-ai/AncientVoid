import { execFile } from "node:child_process";
import { cp, readdir, readFile, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { FastifyInstance } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createHubApp } from "../../../src/composition/app.ts";
import { createActivityReporter } from "../../../src/features/identity/application/activity-reporter.ts";
import { TokenService } from "../../../src/features/identity/infrastructure/tokens.ts";
import { hubAppDeps } from "../../support/hub-app-deps.ts";
import { checkpoints, create, planSetup, shown, todowrite, until, type PlanHub } from "./session-plan.support.ts";

const cli = fileURLToPath(new URL("../../../../hubctl/src/cli.ts", import.meta.url));
const simSource = fileURLToPath(new URL("../../../../../sim", import.meta.url));

/** ADR-0174: Plan und Checkpoint über HTTP und das echte hubctl, mit dem Melde-Zugang der Session (ADR-0164). */
describe("Plan und Checkpoint melden", () => {
  const cleanups: (() => Promise<void>)[] = [];
  let t: Awaited<ReturnType<typeof planSetup>>;
  let hub: PlanHub;
  let app: FastifyInstance;
  let human: string;
  let base: string;
  let reporterFor: (id: string) => string;

  beforeEach(async () => {
    t = await planSetup(cleanups);
    hub = t.boot();
    const tokens = new TokenService(hub.db);
    human = tokens.issue("pixel").token;
    const reporter = createActivityReporter(tokens);
    reporterFor = (id) => reporter(id)!;
    app = await createHubApp(hubAppDeps({ db: hub.db, session: hub.sessions, tokens, registry: hub.registry, auth: { tokens, enforceTailnetIdentity: false } }));
    base = await app.listen({ host: "127.0.0.1", port: 0 });
  });
  afterEach(async () => {
    await app.close();
    for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
  });

  const post = async (path: string, token: string, body: unknown) =>
    (await fetch(`${base}${path}`, { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(body) })).status;
  const detail = async (id: string) => (await (await fetch(`${base}/api/sessions/${id}`, { headers: { authorization: `Bearer ${human}` } })).json()) as { plan: unknown; checkpoint: unknown };
  /** hubctl, wie ein Agent es in seiner Session aufruft: im Projekt, nur mit dem Melde-Zugang. */
  const hubctl = (id: string, args: string[], input = "") =>
    new Promise<{ code: number; out: string }>((resolve) => {
      const env = { ...process.env, AV_LANG: "de", ANCIENTVOID_URL: base, ANCIENTVOID_TOKEN: "", ANCIENTVOID_ACTIVITY_TOKEN: reporterFor(id) };
      const child = execFile(process.execPath, [cli, ...args], { cwd: t.dir, env }, (err, stdout, stderr) => resolve({ code: err ? Number(err.code) : 0, out: stdout + stderr }));
      child.stdin!.end(input);
    });

  it("ein Agent ohne Plan-Werkzeug meldet seinen Plan mit hubctl; die Session zeigt ihn wie jeden anderen", async () => {
    const id = await create(hub, t.dir);
    expect((await detail(id)).plan).toBeNull();
    expect(await hubctl(id, ["plan", id, "--title", "Umbau", "[x] Lesen", "[/] Bauen", "Prüfen"])).toMatchObject({ code: 0 });
    await until(hub, id, ["Lesen:completed", "Bauen:in_progress", "Prüfen:pending"]);
    expect((await detail(id)).plan).toMatchObject({ sessionId: id, title: "Umbau", tasks: [{ status: "completed", order: 0 }, { status: "in_progress", order: 1 }, { status: "pending", order: 2 }] });
    // Modelle schreiben gern den Listenstrich mit.
    expect(await hubctl(id, ["plan", id, "- [x] Lesen", "- [x] Bauen", "* [/] Prüfen"])).toMatchObject({ code: 0 });
    await until(hub, id, ["Lesen:completed", "Bauen:completed", "Prüfen:in_progress"]);
  });

  it("der Melde-Zugang gilt nur für die eigene Session und nur zum Melden", async () => {
    const [own, other] = [await create(hub, t.dir), await create(hub, t.dir)];
    const plan = { tasks: [{ title: "A" }] };
    const token = reporterFor(own);
    expect(await post(`/api/sessions/${own}/plan`, token, plan)).toBe(200);
    expect(await post(`/api/sessions/${other}/plan`, token, plan)).toBe(403);
    expect(await post(`/api/sessions/${other}/checkpoint`, token, { note: "x" })).toBe(403);
    expect(await post(`/api/sessions/${own}/steer`, token, { kind: "prompt", text: "x" })).toBe(403);
    expect((await fetch(`${base}/api/sessions/${own}`, { headers: { authorization: `Bearer ${token}` } })).status).toBe(403);
    expect(await shown(hub, other)).toBeNull();
    expect(await post(`/api/sessions/${own}/plan`, human, { tasks: [{ title: "A", status: "vielleicht" }] })).toBe(400);
    expect(await post(`/api/sessions/${own}/checkpoint`, human, { note: "x", reason: "plan_completed" })).toBe(400);
    expect(await post("/api/sessions/gibt-es-nicht/plan", human, plan)).toBe(422);
  });

  it("ein Checkpoint bringt genau einen Abschnitt der Fortschrittsdatei auf den Stand und lässt sim/ unberührt", async () => {
    const id = await create(hub, t.dir);
    const before = "# Stand\n\n## Suche\n\nVon einer anderen Session.\n";
    await writeFile(join(t.dir, "PROGRESS.md"), before);
    await mkdir(join(t.dir, "sim"));
    await cp(simSource, join(t.dir, "sim"), { recursive: true });
    const simState = async () => Promise.all((await readdir(join(t.dir, "sim"))).sort().map(async (f) => [f, await readFile(join(t.dir, "sim", f), "utf8")]));
    const sim = await simState();
    const progress = () => readFile(join(t.dir, "PROGRESS.md"), "utf8");

    t.emit(id, todowrite([["Login", "completed"], ["Export", "in_progress"], ["Doku", "pending"]]));
    await until(hub, id, ["Login:completed", "Export:in_progress", "Doku:pending"]);
    expect(await progress()).toBe(before);
    expect(await checkpoints(hub, id)).toEqual([]);

    const set = (body: string, ...more: string[]) => hubctl(id, ["checkpoint", id, "--note", "Login fertig, Tests grün", "--reason", "validated", "--file", "PROGRESS.md", "--section", "Login", ...more], body);
    expect(await set("Fertig, Beleg `abc123`.\n")).toMatchObject({ code: 0 });
    expect(await progress()).toBe(`${before}\n## Login\n\nFertig, Beleg \`abc123\`.\n`);
    expect((await detail(id)).checkpoint).toMatchObject({
      reason: "validated", note: "Login fertig, Tests grün", progress: { path: "PROGRESS.md", section: "Login" }, tasks: { total: 3, done: 1, running: ["Export"], open: ["Doku"] },
    });

    // Ohne Kenntnis des aktuellen Abschnitts: abgelehnt, nichts geschrieben, nichts gemeldet.
    const refused = await set("Überschrieben.");
    expect(refused.code).not.toBe(0);
    expect(refused.out).toContain("Fertig, Beleg `abc123`.");
    expect(await progress()).toContain("Fertig, Beleg `abc123`.");
    expect(await checkpoints(hub, id)).toHaveLength(1);
    expect(await set("Fertig und gemessen.", "--replaces", /--replaces (\w+)/.exec(refused.out)![1]!)).toMatchObject({ code: 0 });
    expect(await progress()).toBe(`${before}\n## Login\n\nFertig und gemessen.\n`);
    expect(await simState()).toEqual(sim);
  });
});
