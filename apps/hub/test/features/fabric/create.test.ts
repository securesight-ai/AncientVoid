import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Fastify from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import { FABRIC_SCHEMA_VERSION } from "@ancientvoid/contracts";
import { FabricService } from "../../../src/features/fabric/application/service.ts";
import type { FabricCreateGate } from "../../../src/features/fabric/application/ports.ts";
import { FabricControlFileStore } from "../../../src/features/fabric/infrastructure/control-store.ts";
import { FabricProjectStore } from "../../../src/features/fabric/infrastructure/store.ts";
import { registerFabricRoutes } from "../../../src/features/fabric/presentation/fabric.routes.ts";
import { wireFabricCreateGate } from "../../../src/composition/fabric.ts";
import { createHash } from "node:crypto";

/** EPIC-P96 T96.14 S2: Anlegen über POST /api/fabric/projects. */
const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});
const tmp = () => {
  const d = mkdtempSync(join(tmpdir(), "fabric-create-"));
  dirs.push(d);
  return d;
};
const sha = "a".repeat(40);
const hash = { digest: (v: unknown) => `sha256:${createHash("sha256").update(typeof v === "string" ? v : JSON.stringify(v)).digest("hex")}` as `sha256:${string}` };
const budget = { maxActiveAgents: 2, maxRepairAttempts: 3, maxReplans: 1, maxRuntimeMinutes: 60, completionReserveMinutes: 10 };
const intent = (extra: object = {}) => ({
  schemaVersion: FABRIC_SCHEMA_VERSION,
  rootIntent: "Auth-App bauen",
  requirements: ["REQ-AUTH-001"],
  target: { project: "/srv/demo", targetRef: "main" },
  budget,
  acceptanceProfile: "default-e2e",
  ...extra,
});
const gate = (over: Partial<FabricCreateGate> = {}): FabricCreateGate => ({
  enabled: () => true,
  policyRef: () => "fabric-v1",
  tickSeconds: () => 30,
  resolveTarget: async () => ({ ok: true, repo: "/srv/demo", baseSha: sha }),
  ...over,
});

function setup(over: Partial<FabricCreateGate> = {}, root = tmp()) {
  const service = new FabricService(new FabricProjectStore(root), { control: new FabricControlFileStore(root), hash, createGate: gate(over) });
  const app = Fastify();
  registerFabricRoutes(app, service);
  return { app, service, root };
}
const post = (app: ReturnType<typeof Fastify>, body: unknown, key: string | null = "key-0000001") =>
  app.inject({ method: "POST", url: "/api/fabric/projects", payload: body as object, headers: key ? { "idempotency-key": key } : {} });

describe("POST /api/fabric/projects", () => {
  it("legt an (201), Wiederholung liefert dieselbe Ansicht (200), Hub setzt Basis und ID", async () => {
    const { app, root } = setup();
    const first = await post(app, intent());
    expect(first.statusCode).toBe(201);
    const view = first.json();
    expect(view.projectId).toMatch(/^project-[0-9a-f]{20}$/);
    const saved = new FabricProjectStore(root).load(view.projectId)!;
    expect(saved.project.target).toMatchObject({ baseSha: sha, repo: "/srv/demo" });
    expect(saved.project.policyRef).toBe("fabric-v1");
    expect(saved.planRevision).toBe(1);
    const again = await post(app, intent());
    expect(again.statusCode).toBe(200);
    expect(again.json().projectId).toBe(view.projectId);
    expect((await app.inject({ method: "GET", url: "/api/fabric/projects" })).json().projects).toHaveLength(1);
  });

  it("gleicher Key mit anderem Auftrag: 409; anderer Key: eigenes Projekt", async () => {
    const { app } = setup();
    await post(app, intent());
    const clash = await post(app, intent({ rootIntent: "etwas anderes" }));
    expect(clash.statusCode).toBe(409);
    expect(clash.json().code).toBe("key_conflict");
    expect((await post(app, intent(), "key-0000002")).statusCode).toBe(201);
  });

  it("Pflichtprüfungen: Key fehlt 400, baseSha vom Client 422, Schema 422", async () => {
    const { app } = setup();
    expect((await post(app, intent(), null)).statusCode).toBe(400);
    expect((await post(app, intent(), "kurz")).statusCode).toBe(400);
    const evil = await post(app, intent({ baseSha: sha }));
    expect(evil.statusCode).toBe(422);
    expect(evil.json().code).toBe("schema");
    expect((await post(app, { nope: 1 })).statusCode).toBe(422);
  });

  it("Not-Aus 503, Projekt nicht in der Allowlist 403, Basis nicht lesbar 422 — nichts wird geschrieben", async () => {
    for (const [over, status, code] of [
      [{ enabled: () => false }, 503, "fabric_off"],
      [{ resolveTarget: async () => ({ ok: false as const, code: "project_not_allowed" as const, reason: "nein" }) }, 403, "project_not_allowed"],
      [{ resolveTarget: async () => ({ ok: false as const, code: "base_unresolved" as const, reason: "kein origin" }) }, 422, "base_unresolved"],
    ] as const) {
      const { app } = setup(over);
      const res = await post(app, intent());
      expect(res.statusCode, code).toBe(status);
      expect(res.json().code).toBe(code);
      expect((await app.inject({ method: "GET", url: "/api/fabric/projects" })).json().projects).toEqual([]);
    }
  });

  it("ungültiger Plan (Zyklus) wird abgelehnt, nichts geschrieben", async () => {
    const { app } = setup();
    const f = (id: string) => ({ id, blueprint: "backend", objective: "x", requirements: ["REQ-AUTH-001"], ownership: { write: ["src/**"] }, deliverables: ["i"], verification: { required: ["u"] }, budget });
    const res = await post(app, intent({
      plan: {
        factories: [f("factory-a")],
        tasks: [
          { id: "task-a", factoryId: "factory-a", objective: "a", requirements: ["REQ-AUTH-001"], dependsOn: ["task-b"] },
          { id: "task-b", factoryId: "factory-a", objective: "b", requirements: ["REQ-AUTH-001"], dependsOn: ["task-a"] },
        ],
      },
    }));
    expect(res.statusCode).toBe(422);
    expect(res.json().code).toBe("plan_invalid");
    expect((await app.inject({ method: "GET", url: "/api/fabric/projects" })).json().projects).toEqual([]);
  });

  it("zwei gleichzeitige Anfragen mit gleichem Key: genau ein Projekt", async () => {
    const { app } = setup({ resolveTarget: async () => { await new Promise((r) => setTimeout(r, 20)); return { ok: true, repo: "/srv/demo", baseSha: sha }; } });
    const [a, b] = await Promise.all([post(app, intent()), post(app, intent())]);
    expect([a.statusCode, b.statusCode].sort()).toEqual([200, 201]);
    expect((await app.inject({ method: "GET", url: "/api/fabric/projects" })).json().projects).toHaveLength(1);
  });

  it("überlebt den Neustart: Wiederholung nach Reopen ist 200, anderer Auftrag 409", async () => {
    const { app, root } = setup();
    expect((await post(app, intent())).statusCode).toBe(201);
    const { app: after } = setup({}, root);
    expect((await post(after, intent())).statusCode).toBe(200);
    expect((await post(after, intent({ rootIntent: "anders" }))).statusCode).toBe(409);
  });

  it("Absturz zwischen Journal und Record: der nächste Aufruf mit demselben Key heilt", async () => {
    const root = tmp();
    const { service } = setup({}, root);
    // Journal ohne Record nachstellen: Digest schreiben, Projekt fehlt.
    const probe = await service.create({ intent: (await import("@ancientvoid/contracts")).FabricProjectIntent.parse(intent()), idempotencyKey: "key-heal-0001", at: "2026-12-20T10:00:00.000Z" });
    expect(probe.ok).toBe(true);
    const id = probe.ok ? probe.view.projectId : "";
    rmSync(join(root, id, "snapshot.json"));
    rmSync(join(root, id, "journal.jsonl"));
    const { service: restarted } = setup({}, root);
    const healed = await restarted.create({ intent: (await import("@ancientvoid/contracts")).FabricProjectIntent.parse(intent()), idempotencyKey: "key-heal-0001", at: "2026-12-20T10:01:00.000Z" });
    expect(healed).toMatchObject({ ok: true, created: true });
  });
});

describe("wireFabricCreateGate: Basis aus dem Repo, nie vom Client", () => {
  const allow = (project: string) => ({ settings: () => ({ ok: true as const, config: { enabled: true } as never }), allowsProject: (p: string) => p === project });

  it("liest origin/<ref> und lehnt Schalter, Pfadtricks und fremde Projekte ab", async () => {
    const origin = tmp();
    const repo = join(tmp(), "work");
    const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8", env: { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t" } });
    git(origin, "init", "-q", "-b", "main");
    writeFileSync(join(origin, "a.txt"), "x");
    git(origin, "add", ".");
    git(origin, "commit", "-q", "-m", "init");
    mkdirSync(repo, { recursive: true });
    git(repo, "clone", "-q", origin, ".");
    const head = git(origin, "rev-parse", "HEAD").trim();
    const g = wireFabricCreateGate({ darkFactory: allow(repo) as never });
    expect(await g.resolveTarget(repo, "main")).toEqual({ ok: true, repo: expect.any(String), baseSha: head });
    expect(await g.resolveTarget(repo, "gibt-es-nicht")).toMatchObject({ ok: false, code: "base_unresolved" });
    for (const bad of ["--upload-pack=touch /tmp/x", "-x", "a..b", "main^{commit}", "a b"]) {
      expect(await g.resolveTarget(repo, bad), bad).toMatchObject({ ok: false, code: "base_unresolved" });
    }
    expect(await g.resolveTarget("/srv/fremd", "main")).toMatchObject({ ok: false, code: "project_not_allowed" });
    expect(wireFabricCreateGate({ darkFactory: { ...allow(repo), settings: () => ({ ok: true, config: { enabled: false } as never }) } as never }).enabled()).toBe(false);
    expect(wireFabricCreateGate({ darkFactory: { ...allow(repo), settings: () => ({ ok: false, reason: "kaputt" }) } as never }).enabled()).toBe(false);
  });
});
