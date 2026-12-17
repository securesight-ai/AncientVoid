import { describe, expect, it, beforeAll, afterAll } from "vitest";
import { mkdtemp, rm, writeFile, mkdir, readFile, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basicFeatures } from "@ancientvoid/contracts";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { HubDatabase } from "../../../src/composition/db.ts";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { ProcessRunner } from "@ancientvoid/workers";
import { createHubApp } from "../../../src/composition/app.ts";
import { createSessionManager } from "../../../../../apps/hub/test/support/session-manager.ts";
import { TokenService } from "../../../src/features/identity/infrastructure/tokens.ts";
import { hubAppDeps } from "../../support/hub-app-deps.ts";


/** EPIC-P99 (ADR-0144): Mockup-Routen — Liste, Plan, selbstenthaltende Ansicht, Entscheidung, Grenzen. */
let base: string;
let proj: string;
let outside: string;
let app: FastifyInstance;
let token: string;

const plan = {
  schema: 1,
  id: "satz",
  title: "Testsatz",
  created: "2026-12-05T10:00:00.000Z",
  brief: { goal: "Ziel" },
  screens: [{ id: "start", title: "Start", files: [{ fidelity: "lo", path: "screens/start.lo.html" }, { fidelity: "lo", variant: "b", path: "screens/start.b.lo.html" }] }],
};

beforeAll(async () => {
  base = await mkdtemp(join(tmpdir(), "av-mockups-hub-"));
  proj = join(base, "proj");
  outside = await mkdtemp(join(tmpdir(), "av-mockups-out-"));
  const m = join(proj, "docs", "mockups");
  await mkdir(join(m, "satz", "screens"), { recursive: true });
  await mkdir(join(m, "_kit"), { recursive: true });
  await writeFile(join(m, "_kit", "wire.css"), "/* Bausteine: .wf-page .wf-card */\nbody{margin:0}");
  await writeFile(join(m, "satz", "design-plan.json"), JSON.stringify(plan));
  await writeFile(join(m, "satz", "screens", "start.lo.html"), `<!doctype html><html><head><link rel="stylesheet" href="../../_kit/wire.css"></head><body><script>fetch("https://boese.example")</script><p>Start</p></body></html>`);
  await writeFile(join(m, "alt.html"), "<p>alt</p>");
  await writeFile(join(outside, "geheim.html"), "geheim");
  await symlink(join(outside, "geheim.html"), join(m, "satz", "screens", "link.html"));

  const hubDir = join(base, "hub");
  const db = new HubDatabase(join(hubDir, "hub.db"));
  const store = new EventStore(join(hubDir, "sessions"));
  const registry = new AdapterRegistry();
  registry.register("dummy", () => ({
    id: "dummy",
    version: "0.0.1",
    capabilities: () => ({ reasoning: false, tools: false, cost: false, steer: false, usage: false, nativeDiscovery: "none", nativeResume: "none", features: basicFeatures({ followUp: false, interrupt: false }) }),
    async start(_spec, ctx) {
      return { sessionId: ctx.sessionId };
    },
    async steer() {
      return { ok: true };
    },
    async recover(sessionId) {
      return { sessionId };
    },
    async status() {
      return { state: "healthy" };
    },
    async stop() {},
  }));
  const sessions = createSessionManager({ db: db, events: store, adapters: registry, workers: new ProcessRunner() });
  await sessions.recoverAll();
  const tokens = new TokenService(db);
  token = tokens.issue("test-device").token;
  app = await createHubApp(hubAppDeps({ db,  session: sessions, tokens, registry, auth: { tokens, enforceTailnetIdentity: false }, store, projectRoots: [base] }));
  await app.listen({ port: 0, host: "127.0.0.1" });
});

afterAll(async () => {
  await app.close();
  await rm(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  await rm(outside, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

const headers = (): { authorization: string } => ({ authorization: `Bearer ${token}` });
const q = (extra = ""): string => `project=${encodeURIComponent(proj)}${extra}`;

describe("mockups routes (integration, ADR-0144)", () => {
  it("verlangt Anmeldung", async () => {
    expect((await app.inject({ method: "GET", url: `/api/mockups?${q()}` })).statusCode).toBe(401);
  });

  it("GET /api/mockups listet Satz und Einzeldatei", async () => {
    const res = await app.inject({ method: "GET", url: `/api/mockups?${q()}`, headers: headers() });
    expect(res.statusCode).toBe(200);
    const { sets } = res.json() as { sets: { id: string; status: string }[] };
    expect(sets.map((s) => `${s.id}:${s.status}`).sort()).toEqual(["alt.html:single", "satz:ok"]);
  });

  it("lehnt Projekte außerhalb der projectRoots ab und verlangt Zielangabe", async () => {
    expect((await app.inject({ method: "GET", url: `/api/mockups?project=${encodeURIComponent(outside)}`, headers: headers() })).statusCode).toBe(422);
    expect((await app.inject({ method: "GET", url: "/api/mockups", headers: headers() })).statusCode).toBe(400);
  });

  it("GET /api/mockups/worktrees: Stände des Projekts, Grenzen wie bei der Liste", async () => {
    const ok = await app.inject({ method: "GET", url: `/api/mockups/worktrees?project=${encodeURIComponent(proj)}`, headers: headers() });
    expect(ok.statusCode).toBe(200);
    // Kein Git-Repo ⇒ genau der Projektordner als Haupt-Checkout mit seinen beiden Einträgen.
    expect(ok.json().worktrees).toEqual([{ path: proj, branch: null, main: true, sets: 2, changed: 0, session: null }]);
    expect((await app.inject({ method: "GET", url: `/api/mockups/worktrees?project=${encodeURIComponent(outside)}`, headers: headers() })).statusCode).toBe(422);
    expect((await app.inject({ method: "GET", url: "/api/mockups/worktrees", headers: headers() })).statusCode).toBe(400);
    expect((await app.inject({ method: "GET", url: `/api/mockups/worktrees?project=${encodeURIComponent(proj)}` })).statusCode).toBe(401);
  });

  it("GET /api/mockups/:id liefert den Plan; unbekannt → 404", async () => {
    const ok = await app.inject({ method: "GET", url: `/api/mockups/satz?${q()}`, headers: headers() });
    expect((ok.json() as { plan: { title: string } }).plan.title).toBe("Testsatz");
    expect((await app.inject({ method: "GET", url: `/api/mockups/nix?${q()}`, headers: headers() })).statusCode).toBe(404);
  });

  it("render: Kit eingebettet, CSP ohne Netz, Skripte gesperrt, nosniff (AC-P99-5)", async () => {
    const res = await app.inject({ method: "GET", url: `/api/mockups/satz/render?${q("&path=screens/start.lo.html")}`, headers: headers() });
    expect(res.statusCode).toBe(200);
    expect(res.headers["content-type"]).toContain("text/html");
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(String(res.headers["content-security-policy"])).toContain("default-src 'none'");
    expect(String(res.headers["content-security-policy"])).toContain("script-src 'none'");
    expect(res.body).toContain("body{margin:0}");
    expect(res.body).toContain("Content-Security-Policy");
  });

  it("render: Einzeldatei ohne Plan; Pfad-Flucht, Symlink und fremde Endung → 404", async () => {
    expect((await app.inject({ method: "GET", url: `/api/mockups/alt.html/render?${q()}`, headers: headers() })).statusCode).toBe(200);
    for (const path of ["../../../etc/passwd", "screens/link.html", "design-plan.exe", "/etc/passwd"]) {
      const res = await app.inject({ method: "GET", url: `/api/mockups/satz/render?${q(`&path=${encodeURIComponent(path)}`)}`, headers: headers() });
      expect(res.statusCode, path).toBe(404);
    }
  });

  it("POST decision schreibt in design-plan.json; falsche Variante → 422; unauthentisiert → 401 (AC-P99-6)", async () => {
    expect((await app.inject({ method: "POST", url: `/api/mockups/satz/decision?${q()}`, payload: { variants: { start: "b" } } })).statusCode).toBe(401);
    const bad = await app.inject({ method: "POST", url: `/api/mockups/satz/decision?${q()}`, headers: headers(), payload: { variants: { start: "z" } } });
    expect(bad.statusCode).toBe(422);
    expect((await app.inject({ method: "POST", url: `/api/mockups/satz/decision?${q()}`, headers: headers(), payload: {} })).statusCode).toBe(400);
    const ok = await app.inject({ method: "POST", url: `/api/mockups/satz/decision?${q()}`, headers: headers(), payload: { variants: { start: "b" }, reason: "klarer" } });
    expect(ok.statusCode).toBe(200);
    const saved = JSON.parse(await readFile(join(proj, "docs", "mockups", "satz", "design-plan.json"), "utf8")) as { decision: { variants: Record<string, string> } };
    expect(saved.decision.variants).toEqual({ start: "b" });
    const list = (await app.inject({ method: "GET", url: `/api/mockups?${q()}`, headers: headers() })).json() as { sets: { id: string; decided: boolean }[] };
    expect(list.sets.find((s) => s.id === "satz")!.decided).toBe(true);
  });

  it("Komponenten-Suche: lokal immer, shadcn als „nicht eingerichtet“ benannt, Parameter geprüft (ADR-0145)", async () => {
    const res = await app.inject({ method: "GET", url: `/api/mockups/components?${q("&text=card")}`, headers: headers() });
    expect(res.statusCode).toBe(200);
    const body = res.json() as { results: { ref: { source: string; name: string } }[]; sources: { id: string; ok: boolean; note?: string }[] };
    expect(body.results.map((r) => r.ref.name)).toEqual(["wf-card"]);
    expect(body.sources.find((s) => s.id === "local")?.ok).toBe(true);
    expect(body.sources.find((s) => s.id === "shadcn")?.note).toMatch(/nicht eingerichtet/);
    expect((await app.inject({ method: "GET", url: `/api/mockups/components?${q(`&text=${"x".repeat(300)}`)}`, headers: headers() })).statusCode).toBe(422);
    expect((await app.inject({ method: "GET", url: `/api/mockups/components?project=${encodeURIComponent(outside)}`, headers: headers() })).statusCode).toBe(422);
  });
});
