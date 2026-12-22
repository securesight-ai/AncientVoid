import { describe, expect, it, beforeAll, afterAll } from "vitest";
import { mkdtemp, rm, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { HubDatabase } from "../src/composition/db.ts";
import { EventStore } from "../src/features/sessions/infrastructure/eventstore.ts";
import { AdapterRegistry } from "../src/composition/adapter-registry.ts";
import { ProcessRunner } from "@ancientvoid/workers";
import { createHubApp } from "../src/composition/app.ts";
import { defaultSearchIo } from "../src/features/search/index.ts";
import { removeIndex } from "../src/features/search/infrastructure/qmd-search.ts";
import { createSessionManager } from "./support/session-manager.ts";
import { wireIdentity } from "../src/composition/identity.ts";
import { itQmd } from "./server.support.ts";
import { hubAppDeps } from "./support/hub-app-deps.ts";

describe("hub server — /api/search* routes (T3.8)", () => {
  let dir: string;
  let app: FastifyInstance;
  let token: string;

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "ancientvoid-srv-search-"));
    const db = new HubDatabase(":memory:");
    const store = new EventStore(dir);
    const registry = new AdapterRegistry();
    const sessions = createSessionManager({ db: db, events: store, adapters: registry, workers: new ProcessRunner() });
    const tokens = wireIdentity(db).tokens;
    token = tokens.issue("test-device").token;
    app = await createHubApp(hubAppDeps({ db,  session: sessions, tokens, registry, auth: { tokens, enforceTailnetIdentity: false } }));
  });

  afterAll(async () => {
    await app.close().catch(() => undefined);
    await removeIndex(dir, defaultSearchIo()).catch(() => undefined);
    await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });

  it("rejects a missing project param with 400, not a crash", async () => {
    const res = await app.inject({ method: "GET", url: "/api/search?q=x", headers: { authorization: `Bearer ${token}` } });
    expect(res.statusCode).toBe(400);
  });

  it("/api/search/status reports a real, never-indexed project honestly", async () => {
    const res = await app.inject({
      method: "GET",
      url: `/api/search/status?project=${encodeURIComponent(dir)}`,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.indexed).toBe(false);
  });

  itQmd(
    "a search on a never-indexed project starts real indexing (202) and later serves real results (200)",
    async () => {
      await writeFile(join(dir, "note.md"), "the launch code is banana-quasar-77", "utf8");
      const first = await app.inject({
        method: "GET",
        url: `/api/search?project=${encodeURIComponent(dir)}&q=launch+code`,
        headers: { authorization: `Bearer ${token}` },
      });
      expect(first.statusCode).toBe(202);
      expect(first.json()).toEqual({ status: "indexing", results: [] });

      // Real embedding of one tiny file — bounded, not instant.
      await new Promise((r) => setTimeout(r, 8000));

      const second = await app.inject({
        method: "GET",
        url: `/api/search?project=${encodeURIComponent(dir)}&q=launch+code+banana`,
        headers: { authorization: `Bearer ${token}` },
      });
      expect(second.statusCode).toBe(200);
      const body = second.json();
      expect(body.status).toBe("ready");
      expect(body.results.some((r: { file: string }) => r.file === "note.md")).toBe(true);
    },
    30_000,
  );

  it("/api/search/file reads a real file and rejects a path outside the project", async () => {
    await writeFile(join(dir, "hello.txt"), "hi there", "utf8");
    const ok = await app.inject({
      method: "GET",
      url: `/api/search/file?project=${encodeURIComponent(dir)}&path=hello.txt`,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().content).toBe("hi there");

    const escape = await app.inject({
      method: "GET",
      url: `/api/search/file?project=${encodeURIComponent(dir)}&path=${encodeURIComponent("../../etc/passwd")}`,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(escape.statusCode).toBe(404);
  });

  it("/api/search/docs lists every markdown doc with its first heading, without qmd", async () => {
    await writeFile(join(dir, "readme.md"), "# Lesemich\n\nInhalt", "utf8");
    await mkdir(join(dir, "docs", "adr"), { recursive: true });
    await writeFile(join(dir, "docs", "adr", "0001.md"), "# Erste Entscheidung\n", "utf8");
    await writeFile(join(dir, "docs", "ohne-titel.md"), "nur Text", "utf8");
    await writeFile(join(dir, "ignored.txt"), "kein Markdown", "utf8");
    await mkdir(join(dir, "node_modules", "dep"), { recursive: true });
    await writeFile(join(dir, "node_modules", "dep", "pack.md"), "# weg hier", "utf8");

    const res = await app.inject({
      method: "GET",
      url: `/api/search/docs?project=${encodeURIComponent(dir)}`,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(200);
    const docs = res.json().docs as { path: string; title: string | null }[];
    const paths = docs.map((d) => d.path);
    // Der qmd-Test derselben Suite kann ein „note.md“ hinterlassen — hier
    // zählt, was dieser Test anlegt (und was nie auftaucht).
    expect(paths).toContain("readme.md");
    expect(paths).toContain("docs/adr/0001.md");
    expect(paths).toContain("docs/ohne-titel.md");
    expect(paths).not.toContain("ignored.txt");
    expect(paths.some((p) => p.startsWith("node_modules/"))).toBe(false);
    expect(paths).toEqual([...paths].sort((a, b) => a.localeCompare(b)));
    expect(docs.find((d) => d.path === "readme.md")?.title).toBe("Lesemich");
    expect(docs.find((d) => d.path === "docs/ohne-titel.md")?.title).toBeNull();
  });
});
