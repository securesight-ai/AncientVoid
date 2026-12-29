import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { basicFeatures, type Adapter } from "@ancientvoid/contracts";
import { ProcessRunner } from "@ancientvoid/workers";
import { HubDatabase } from "../../../src/composition/db.ts";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { createHubApp } from "../../../src/composition/app.ts";
import { createSessionManager } from "../../support/session-manager.ts";
import { TokenService } from "../../../src/features/identity/infrastructure/tokens.ts";
import { hubAppDeps } from "../../support/hub-app-deps.ts";

/**
 * Plan Schritt 9, zweiter Teil (Punkt 2, Teil 2): Harnesses halten eigene Gesprächskopien. Der Hub
 * listet sie, und beim Löschen eines Gesprächs vergisst der Harness die Kopie **dieses** Gesprächs.
 */
const EIGEN = "20261229-144655-c79187";
const FREMD = "20261228-100847-ce7477";

describe("hub route — Gesprächskopien des Harness (Schritt 9)", () => {
  let dir: string;
  let app: FastifyInstance;
  let token: string;
  const vergessen: string[] = [];
  let anfragen = 0;

  const treu: Adapter = {
    id: "fv",
    version: "0.0.1",
    capabilities: () => ({
      reasoning: false, tools: false, cost: false, steer: true, usage: false,
      nativeDiscovery: "none", nativeResume: "none",
      features: basicFeatures({ modelChoice: "start", modelSwitch: true, forgetsConversation: true }),
    }),
    async start(_spec, ctx) {
      ctx.emit({ type: "system", summary: "fv meldet seinen Kenner", payload: { kind: "fv.kenner", nativeSessionId: EIGEN } });
      return { sessionId: ctx.sessionId };
    },
    async steer() { return { ok: true }; },
    async status() { return { state: "healthy" }; },
    async stop() {},
    async conversationCopies() {
      anfragen += 1;
      return [
        { native: EIGEN, datei: `/home/kaib/.freehand/sessions/${EIGEN}` },
        { native: FREMD, datei: `/home/kaib/.freehand/sessions/${FREMD}` },
      ];
    },
    async forgetConversation(kenner: string) { vergessen.push(kenner); return true; },
  };

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "ancientvoid-kopien-"));
    const db = new HubDatabase(":memory:");
    const registry = new AdapterRegistry();
    registry.register("fv", () => treu);
    const sessions = createSessionManager({
      db, events: new EventStore(dir), adapters: registry, workers: new ProcessRunner(),
      dailyCapUsd: null, reportingSinks: [], observability: {}, defaultPermissionMode: "auto",
    });
    const tokens = new TokenService(db);
    token = tokens.issue("test-device").token;
    app = await createHubApp(hubAppDeps({ db, session: sessions, tokens, registry, auth: { tokens, enforceTailnetIdentity: false } }));
  });

  afterAll(async () => {
    await app.close().catch(() => undefined);
    await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });

  const aufruf = (methode: "GET" | "POST" | "DELETE", url: string, payload?: Record<string, unknown>) =>
    app.inject({ method: methode, url, headers: { authorization: `Bearer ${token}` }, ...(payload !== undefined ? { payload } : {}) });
  const antwort = async (methode: "GET" | "POST" | "DELETE", url: string, payload?: Record<string, unknown>) =>
    (await aufruf(methode, url, payload)).json() as Record<string, unknown>;

  it("nennt die Kopien und ordnet die eigene dem Gespräch zu", async () => {
    const gespraech = (await antwort("POST", "/api/sessions", { adapter: "fv", project: "/tmp" })) as unknown as { id: string };
    const meldung = (await antwort("GET", "/api/adapters/fv/copies")) as {
      adapterId: string; grund: string | null;
      kopien: { native: string; datei: string; hubSitzung: string | null }[];
    };
    expect(meldung.adapterId).toBe("fv");
    expect(meldung.grund).toBeNull();
    expect(meldung.kopien.map((k) => k.native)).toEqual([EIGEN, FREMD]); // die Reihenfolge des Harness — sortiert, bevor sie den Hub erreicht
    expect(meldung.kopien.find((k) => k.native === EIGEN)?.hubSitzung).toBe(gespraech.id);
    expect(meldung.kopien.find((k) => k.native === FREMD)?.hubSitzung).toBeNull();
    expect(anfragen).toBe(1);
  });

  it("vergisst beim Löschen genau die Kopie dieses Gesprächs", async () => {
    const gespraech = (await antwort("POST", "/api/sessions", { adapter: "fv", project: "/tmp" })) as unknown as { id: string };
    await aufruf("POST", `/api/sessions/${gespraech.id}/stop`);
    const geloescht = await aufruf("DELETE", `/api/sessions/${gespraech.id}`);
    expect(geloescht.statusCode).toBe(204);
    expect(vergessen).toEqual([EIGEN]);
  });

  it("weist Adapter ohne diese Fähigkeit ruhig aus", async () => {
    const meldung = (await antwort("GET", "/api/adapters/anderer/copies")) as { error?: string };
    expect(meldung.error).toBe("unknown adapter");
  });
});
