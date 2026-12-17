import { execFileSync } from "node:child_process";
import { chmodSync, writeFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { HubDatabase } from "../../../src/composition/db.ts";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { ProcessRunner } from "@ancientvoid/workers";
import { createHubApp } from "../../../src/composition/app.ts";
import { createSessionManager } from "../../../../../apps/hub/test/support/session-manager.ts";
import { TokenService } from "../../../src/features/identity/infrastructure/tokens.ts";
import { hubAppDeps } from "../../support/hub-app-deps.ts";


/** EPIC-P91 T91.10 (ADR-0132): die Routen gegen eine `entire`-Attrappe im PATH. */
describe.skipIf(process.platform === "win32")("Entire-Routen", () => {
  let base: string;
  let repo: string;
  let app: FastifyInstance;
  let token: string;
  const path = process.env.PATH;
  const stub = (body: string) => {
    writeFileSync(join(base, "bin", "entire"), `#!/bin/sh\n${body}\n`);
    chmodSync(join(base, "bin", "entire"), 0o755);
  };
  const get = (url: string, authorization = `Bearer ${token}`) => app.inject({ method: "GET", url, headers: { authorization } });
  const at = (route: string) => `${route}${route.includes("?") ? "&" : "?"}project=${encodeURIComponent(repo)}`;

  beforeAll(async () => {
    base = await mkdtemp(join(tmpdir(), "av-entire-hub-"));
    repo = join(base, "proj");
    execFileSync("git", ["init", "-q", repo]);
    execFileSync("git", ["-C", repo, "remote", "add", "origin", "https://github.com/acme/app.git"]);
    execFileSync("mkdir", [join(base, "bin")]);
    process.env.PATH = `${join(base, "bin")}${delimiter}${path}`;
    const hub = join(base, "hub");
    const db = new HubDatabase(join(hub, "hub.db"));
    const store = new EventStore(join(hub, "sessions"));
    const registry = new AdapterRegistry();
    const sessions = createSessionManager({ db: db, events: store, adapters: registry, workers: new ProcessRunner() });
    const tokens = new TokenService(db);
    token = tokens.issue("test-device").token;
    app = await createHubApp(hubAppDeps({ db,  session: sessions, tokens, registry, auth: { tokens, enforceTailnetIdentity: false }, store, projectRoots: [base], dataDir: hub }));
  });

  afterAll(async () => {
    process.env.PATH = path;
    await app.close();
    await rm(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });

  it("AC-P91-8: nicht angemeldet ist ein Zustand (200); die Git-Seite bleibt nutzbar", async () => {
    stub(`echo "Not logged in. Run 'entire login' to authenticate." >&2; exit 1`);
    const res = await get(at("/api/entire/trails"));
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: false, reason: "not_logged_in", message: expect.stringContaining("Entire nicht verbunden") });
    expect((await get(at("/api/git-graph"))).statusCode).toBe(200);
  });

  it("liefert Timeline und Checkpoint; falsche Angaben sind 400, fremde Ordner 422", async () => {
    stub(`case "$2" in timeline) echo '{"items":[],"commitCount":0,"incomplete":false}';; explain) echo '{"checkpoint_id":"a3b2c4d5e6f7","sessions":[]}';; *) exit 2;; esac`);
    expect((await get(at("/api/entire/timeline?trail=1&branch=main"))).json()).toMatchObject({ ok: true, entries: [] });
    expect((await get(at("/api/entire/checkpoints/a3b2c4d5e6f7"))).json()).toMatchObject({ ok: true, id: "a3b2c4d5e6f7" });
    expect((await get(at("/api/entire/timeline?trail=x&branch=main"))).statusCode).toBe(400);
    expect((await get(at("/api/entire/checkpoints/--help"))).statusCode).toBe(400);
    expect((await get("/api/entire/trails")).statusCode).toBe(400);
    expect((await get(`/api/entire/trails?project=${encodeURIComponent(tmpdir())}`)).statusCode).toBe(422);
    expect((await get(at("/api/entire/trails"), "")).statusCode).toBe(401);
  });
});
