import { describe, expect, it } from "vitest";
import { mkdtemp, rm, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { HubDatabase } from "../../../src/composition/db.ts";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { claudeDiscoverySource } from "../../../src/features/discovery/infrastructure/sources.ts";
import { ProcessRunner } from "@ancientvoid/workers";
import { createHubApp } from "../../../src/composition/app.ts";
import { createSessionManager } from "../../../../../apps/hub/test/support/session-manager.ts";
import { TokenService } from "../../../src/features/identity/infrastructure/tokens.ts";
import { hubAppDeps } from "../../support/hub-app-deps.ts";


describe("GET /api/inventory and discovery sources", () => {
  it("returns probed cells without calling a real binary, and lists a scanned transcript", async () => {
    const dir = await mkdtemp(join(tmpdir(), "ancientvoid-inv-"));
    const claude = join(dir, "claude");
    const project = join(claude, "projects", "-tmp-demo");
    await mkdir(project, { recursive: true });
    await writeFile(join(project, "sess-9.jsonl"), "{}\n");
    const db = new HubDatabase(":memory:");
    const store = new EventStore(dir);
    const registry = new AdapterRegistry();
    const sessions = createSessionManager({ db: db, events: store, adapters: registry, workers: new ProcessRunner() });
    const tokens = new TokenService(db);
    const token = tokens.issue("phone").token;
    let running = 0, peak = 0, calls = 0;
    const app = await createHubApp(hubAppDeps({ session: sessions,
      db, tokens,
      registry,
      auth: { tokens, enforceTailnetIdentity: false },
      discoverySources: [claudeDiscoverySource(claude)],
      probeRunner: {
        async run() {
          calls++;
          peak = Math.max(peak, ++running);
          await Promise.resolve();
          running--;
          return { code: 0, output: "9.9.9\n" };
        },
      },
    }));
    const headers = { authorization: `Bearer ${token}` };
    const inventory = await app.inject({ method: "GET", url: "/api/inventory", headers });
    const first = calls;
    await app.inject({ method: "GET", url: "/api/inventory", headers });
    expect(peak).toBe(1);
    expect(calls).toBe(first);
    const discovery = await app.inject({ method: "GET", url: "/api/discovery", headers });
    expect(inventory.statusCode).toBe(200);
    expect(inventory.json().items.find((item: { id: string }) => item.id === "claude")).toMatchObject({
      version: "9.9.9",
      discovery: "verified",
    });
    expect(discovery.json().items).toEqual(
      expect.arrayContaining([expect.objectContaining({ nativeSessionId: "sess-9", adapter: "claude", parentSessionId: null })]),
    );
    await app.close();
    await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });
});
