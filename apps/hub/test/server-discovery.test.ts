import { describe, expect, it, vi } from "vitest";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { HubDatabase } from "../src/composition/db.ts";
import { EventStore } from "../src/features/sessions/infrastructure/eventstore.ts";
import { AdapterRegistry } from "../src/composition/adapter-registry.ts";
import { ProcessRunner } from "@ancientvoid/workers";
import { createAdapter as createDummy } from "@ancientvoid/adapter-dummy";
import { createHubApp } from "../src/composition/app.ts";
import { createSessionManager } from "./support/session-manager.ts";
import { wireIdentity } from "../src/composition/identity.ts";
import { hubAppDeps } from "./support/hub-app-deps.ts";

describe("hub server — pwaDir resolution (BUG-0009)", () => {
  async function buildApp(pwaDir?: string) {
    const dir = await mkdtemp(join(tmpdir(), "ancientvoid-srv-pwa-"));
    const db = new HubDatabase(":memory:");
    const store = new EventStore(dir);
    const registry = new AdapterRegistry();
    registry.register("dummy", createDummy, {});
    const sessions = createSessionManager({ db: db, events: store, adapters: registry, workers: new ProcessRunner() });
    const tokens = wireIdentity(db).tokens;
    const app = await createHubApp(hubAppDeps({ session: sessions,
      db, tokens,
      registry,
      auth: { tokens, enforceTailnetIdentity: false },
      ...(pwaDir ? { pwaDir } : {}),
    }));
    return { app, cleanup: () => rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }) };
  }

  it("a pwaDir that doesn't resolve to an existing directory doesn't crash the app and still serves /api/*", async () => {
    // Found via a real end-to-end run: the shipped hub.config.example.json
    // had a pwaDir that resolved outside the repo when the README's own
    // Quick Start was followed literally (cp to repo root, run from repo
    // root) — this used to fail with zero log output, just a bare 404 on
    // every non-/api/ request with no clue why.
    const { app, cleanup } = await buildApp("./this-directory-does-not-exist");
    try {
      const health = await app.inject({ method: "GET", url: "/api/health" });
      expect(health.statusCode).toBe(200);
      const root = await app.inject({ method: "GET", url: "/" });
      expect(root.statusCode).toBe(404);
    } finally {
      await app.close().catch(() => undefined);
      await cleanup();
    }
  });

  it("liefert große Dateien gepackt aus", async () => {
    const pwaDir = await mkdtemp(join(tmpdir(), "ancientvoid-pwa-dist-"));
    await writeFile(join(pwaDir, "index.html"), "<p>ancientvoid</p>".repeat(1000));
    const { app, cleanup } = await buildApp(pwaDir);
    try {
      const root = await app.inject({ method: "GET", url: "/", headers: { "accept-encoding": "gzip" } });
      expect(root.headers["content-encoding"]).toBe("gzip");
    } finally {
      await app.close().catch(() => undefined);
      await cleanup();
      await rm(pwaDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });

  it("a valid pwaDir serves the SPA shell for non-/api/ routes", async () => {
    const pwaDir = await mkdtemp(join(tmpdir(), "ancientvoid-pwa-dist-"));
    await import("node:fs/promises").then((fs) => fs.writeFile(join(pwaDir, "index.html"), "<!doctype html><title>ancientvoid</title>"));
    const { app, cleanup } = await buildApp(pwaDir);
    try {
      const root = await app.inject({ method: "GET", url: "/" });
      expect(root.statusCode).toBe(200);
      expect(root.body).toContain("ancientvoid");
      // SPA fallback: any non-/api/ path (client-side routing) serves the
      // same shell, not a 404.
      const spaRoute = await app.inject({ method: "GET", url: "/some/client/route" });
      expect(spaRoute.statusCode).toBe(200);
      expect(spaRoute.body).toContain("ancientvoid");
    } finally {
      await app.close().catch(() => undefined);
      await cleanup();
      await rm(pwaDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });
});

describe("hub server — project auto-discovery (T1.5-4, AC-P1.5-4/5)", () => {
  async function buildApp(projectRoots: string[], projectIgnore: string[] = []) {
    const dir = await mkdtemp(join(tmpdir(), "ancientvoid-srv-projects-"));
    const db = new HubDatabase(":memory:");
    const store = new EventStore(dir);
    const registry = new AdapterRegistry();
    registry.register("dummy", createDummy, {});
    const sessions = createSessionManager({ db: db, events: store, adapters: registry, workers: new ProcessRunner() });
    const tokens = wireIdentity(db).tokens;
    const token = tokens.issue("test-device").token;
    const app = await createHubApp(hubAppDeps({ session: sessions,
      db, tokens,
      registry,
      auth: { tokens, enforceTailnetIdentity: false },
      projectRoots, projectIgnore,
    }));
    return { app, token, cleanup: () => rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }) };
  }

  it("GET /api/projects lists real repos under a configured root", async () => {
    const root = await mkdtemp(join(tmpdir(), "ancientvoid-projects-root-"));
    const repo = join(root, "AncientVoid");
    await import("node:fs/promises").then((fs) => fs.mkdir(join(repo, ".git"), { recursive: true }));
    const { app, token, cleanup } = await buildApp([root]);
    try {
      const res = await app.inject({
        method: "GET",
        url: "/api/projects",
        headers: { authorization: `Bearer ${token}` },
      });
      expect(res.statusCode).toBe(200);
      const body = res.json() as { projects: { name: string; path: string }[]; warnings: string[] };
      expect(body.warnings).toEqual([]);
      expect(body.projects.map((p) => p.name)).toEqual(["AncientVoid"]);
      expect(body.projects[0]!.path).toBe(repo);
      expect(body.projects[0]).toMatchObject({ isWorktree: false, worktreeOf: null });
    } finally {
      await app.close().catch(() => undefined);
      await cleanup();
      await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });

  it("GET /api/projects lässt projectIgnore aus (BUG-0388)", async () => {
    const root = await mkdtemp(join(tmpdir(), "ancientvoid-projects-ignore-"));
    const mkdir = await import("node:fs/promises").then((fs) => fs.mkdir);
    await mkdir(join(root, "keep", ".git"), { recursive: true });
    await mkdir(join(root, "scratch-1"), { recursive: true });
    await mkdir(join(root, "scratch-2"), { recursive: true });
    const { app, token, cleanup } = await buildApp([root], ["scratch-*"]);
    try {
      const res = await app.inject({ method: "GET", url: "/api/projects", headers: { authorization: `Bearer ${token}` } });
      const body = res.json() as { projects: { name: string }[] };
      expect(body.projects.map((p) => p.name)).toEqual(["keep"]);
    } finally {
      await app.close().catch(() => undefined);
      await cleanup();
      await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });

  it("POST /api/sessions rejects a project path outside the configured roots", async () => {
    const root = await mkdtemp(join(tmpdir(), "ancientvoid-projects-root-"));
    const outside = await mkdtemp(join(tmpdir(), "ancientvoid-projects-outside-"));
    const { app, token, cleanup } = await buildApp([root]);
    try {
      const res = await app.inject({
        method: "POST",
        url: "/api/sessions",
        headers: { authorization: `Bearer ${token}` },
        payload: { adapter: "dummy", project: outside },
      });
      expect(res.statusCode).toBe(422);
    } finally {
      await app.close().catch(() => undefined);
      await cleanup();
      await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
      await rm(outside, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });

  it("POST /api/sessions accepts a project path inside a configured root", async () => {
    const root = await mkdtemp(join(tmpdir(), "ancientvoid-projects-root-"));
    const repo = join(root, "AncientVoid");
    await import("node:fs/promises").then((fs) => fs.mkdir(repo, { recursive: true }));
    const { app, token, cleanup } = await buildApp([root]);
    try {
      const res = await app.inject({
        method: "POST",
        url: "/api/sessions",
        headers: { authorization: `Bearer ${token}` },
        payload: { adapter: "dummy", project: repo },
      });
      expect(res.statusCode).toBe(201);
    } finally {
      await app.close().catch(() => undefined);
      await cleanup();
      await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });
});

describe("hub server — POST /api/prompt-enhance (T1.5-8)", () => {
  async function buildApp(projectRoots: string[]) {
    const dir = await mkdtemp(join(tmpdir(), "ancientvoid-srv-enhance-"));
    const db = new HubDatabase(":memory:");
    const store = new EventStore(dir);
    const registry = new AdapterRegistry();
    registry.register("dummy", createDummy, {});
    // BUG-0061: a dsh ACP registration under a free-form id — same shape
    // as a real hub.config.json entry (module @ancientvoid/adapter-acp, preset dsh).
    registry.register("deepseek", createDummy, { preset: "dsh" }, "@ancientvoid/adapter-acp");
    const sessions = createSessionManager({ db: db, events: store, adapters: registry, workers: new ProcessRunner() });
    const tokens = wireIdentity(db).tokens;
    const token = tokens.issue("test-device").token;
    const app = await createHubApp(hubAppDeps({ session: sessions,
      db, tokens,
      registry,
      auth: { tokens, enforceTailnetIdentity: false },
      projectRoots,
    }));
    return { app, token, cleanup: () => rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }) };
  }

  it("reports per-registration enhance support in /api/adapters — true for dsh ACP, false for dummy (BUG-0061)", async () => {
    const { app, token, cleanup } = await buildApp([]);
    try {
      const res = await app.inject({ method: "GET", url: "/api/adapters", headers: { authorization: `Bearer ${token}` } });
      expect(res.statusCode).toBe(200);
      const adapters = res.json() as { id: string; enhance: boolean }[];
      // 2026-10-25: enhancePrompt falls back to opencode for ANY adapter —
      // the per-registration flag is true everywhere now (Verbessern-Button
      // must never be dead for a valid adapter selection).
      expect(adapters.find((a) => a.id === "deepseek")?.enhance).toBe(true);
      expect(adapters.find((a) => a.id === "dummy")?.enhance).toBe(true);
    } finally {
      await app.close().catch(() => undefined);
      await cleanup();
    }
  });

  it("400s on an invalid body (missing project)", async () => {
    const { app, token, cleanup } = await buildApp([]);
    try {
      const res = await app.inject({
        method: "POST",
        url: "/api/prompt-enhance",
        headers: { authorization: `Bearer ${token}` },
        payload: { adapter: "claude", text: "hello" },
      });
      expect(res.statusCode).toBe(400);
    } finally {
      await app.close().catch(() => undefined);
      await cleanup();
    }
  });

  it("422s when the project path is outside configured projectRoots — same guard as session creation", async () => {
    const root = await mkdtemp(join(tmpdir(), "ancientvoid-enhance-root-"));
    const outside = await mkdtemp(join(tmpdir(), "ancientvoid-enhance-outside-"));
    const { app, token, cleanup } = await buildApp([root]);
    try {
      const res = await app.inject({
        method: "POST",
        url: "/api/prompt-enhance",
        headers: { authorization: `Bearer ${token}` },
        payload: { adapter: "claude", text: "hello", project: outside },
      });
      expect(res.statusCode).toBe(422);
    } finally {
      await app.close().catch(() => undefined);
      await cleanup();
      await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
      await rm(outside, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });

  it("falls back to opencode when the adapter has no native enhancer", async () => {
    // Hermetisch: das echte `opencode` der Maschine (Netz, Login) ließ den Test sporadisch ins Timeout laufen.
    vi.stubEnv("PATH", "");
    const { app, token, cleanup } = await buildApp([]);
    try {
      const res = await app.inject({
        method: "POST",
        url: "/api/prompt-enhance",
        headers: { authorization: `Bearer ${token}` },
        payload: { adapter: "dummy", text: "hello", project: "/tmp" },
      });
      // 2026-10-25: fallback to opencode — never "no enhancer wired up".
      expect(res.statusCode).toBe(502);
      expect(res.json().error ?? "").not.toContain("no enhancer wired up");
    } finally {
      vi.unstubAllEnvs();
      await app.close().catch(() => undefined);
      await cleanup();
    }
  });
});

describe("hub server — GET /api/skills (T1.5-10)", () => {
  async function buildApp(projectRoots: string[]) {
    const dir = await mkdtemp(join(tmpdir(), "ancientvoid-srv-skills-"));
    const db = new HubDatabase(":memory:");
    const store = new EventStore(dir);
    const registry = new AdapterRegistry();
    registry.register("dummy", createDummy, {});
    const sessions = createSessionManager({ db: db, events: store, adapters: registry, workers: new ProcessRunner() });
    const tokens = wireIdentity(db).tokens;
    const token = tokens.issue("test-device").token;
    const app = await createHubApp(hubAppDeps({ session: sessions,
      db, tokens,
      registry,
      auth: { tokens, enforceTailnetIdentity: false },
      projectRoots,
    }));
    return { app, token, cleanup: () => rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }) };
  }

  it("400s without a project query param", async () => {
    const { app, token, cleanup } = await buildApp([]);
    try {
      const res = await app.inject({ method: "GET", url: "/api/skills", headers: { authorization: `Bearer ${token}` } });
      expect(res.statusCode).toBe(400);
    } finally {
      await app.close().catch(() => undefined);
      await cleanup();
    }
  });

  it("422s when the project is outside configured projectRoots", async () => {
    const root = await mkdtemp(join(tmpdir(), "ancientvoid-skills-root-"));
    const outside = await mkdtemp(join(tmpdir(), "ancientvoid-skills-outside-"));
    const { app, token, cleanup } = await buildApp([root]);
    try {
      const res = await app.inject({
        method: "GET",
        url: `/api/skills?project=${encodeURIComponent(outside)}`,
        headers: { authorization: `Bearer ${token}` },
      });
      expect(res.statusCode).toBe(422);
    } finally {
      await app.close().catch(() => undefined);
      await cleanup();
      await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
      await rm(outside, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });

  it("returns a real project's skills/agents when the project is allowed", async () => {
    const root = await mkdtemp(join(tmpdir(), "ancientvoid-skills-root-"));
    const repo = join(root, "repo");
    const skillDir = join(repo, ".claude", "skills", "demo");
    await import("node:fs/promises").then((fs) => fs.mkdir(skillDir, { recursive: true }));
    await import("node:fs/promises").then((fs) =>
      fs.writeFile(join(skillDir, "SKILL.md"), "---\nname: demo\ndescription: a demo skill\n---\n"),
    );
    const { app, token, cleanup } = await buildApp([root]);
    try {
      const res = await app.inject({
        method: "GET",
        url: `/api/skills?project=${encodeURIComponent(repo)}`,
        headers: { authorization: `Bearer ${token}` },
      });
      expect(res.statusCode).toBe(200);
      const body = res.json() as { items: { kind: string; name: string; layer?: string }[] };
      expect(body.items).toEqual(
        expect.arrayContaining([
          { kind: "skill", name: "demo", description: "a demo skill" },
          expect.objectContaining({ kind: "skill", name: "task", layer: "base" }),
        ]),
      );
      expect(body.items.filter((item) => item.layer === "base").map((item) => item.name).sort()).toEqual([
        "change",
        "investigate",
        "review",
        "task",
      ]);
    } finally {
      await app.close().catch(() => undefined);
      await cleanup();
      await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });
});