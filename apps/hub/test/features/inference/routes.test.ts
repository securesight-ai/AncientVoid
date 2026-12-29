import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { SessionsService as SessionManager } from "../../../src/features/sessions/application/sessions-service.ts";
import { HubDatabase } from "../../../src/composition/db.ts";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { createInferenceTracker, type InferenceTracker } from "../../../src/features/inference/application/tracker.ts";
import { ProcessRunner } from "@ancientvoid/workers";
import { InferenceSnapshot, InferenceSourceList } from "@ancientvoid/contracts";
import Fastify, { type FastifyInstance } from "fastify";
import { createHubApp } from "../../../src/composition/app.ts";
import { registerInferenceRoutes } from "../../../src/features/inference/presentation/inference.routes.ts";
import { createSessionManager } from "../../../../../apps/hub/test/support/session-manager.ts";
import { TokenService } from "../../../src/features/identity/infrastructure/tokens.ts";
import { hubAppDeps } from "../../support/hub-app-deps.ts";


/**
 * EPIC-P79 (ADR-0125): GET /api/inference/sources und /api/inference/snapshot —
 * Contract-Stabilität, ehrliche leere Liste ohne Konfiguration, keine stillen
 * Rückfälle bei unbekannter Quellen-Id.
 */

const STRATA = {
  engine: { model: "Qwen3.8-Flash", version: "0.9", max_context: 131072 },
  live: { state: "generating", tok_s: 48.2, queued: 0, generated: 120, elapsed_s: 3 },
  totals: { requests: 12, prompt_tokens: 90000, reused: 84000, output_tokens: 9000, prompt_ms: 40000, decode_ms: 180000 },
  hardware: { gpu_util: 0.8, gpu_temp: 66, gpu_mem_used: 30_000_000_000, gpu_mem_total: 34_000_000_000 },
  hardware_static: { gpu_name: "RX 7900 XTX" },
  conversation_cache: { bytes: 1, evictions: 0 },
  history: { tok_s: [40, 41], prefill_tok_s_mean: [500], ram_used: [60_000_000_000] },
  requests: [
    { id: "a1", prompt_tokens: 9000, reused: 8900, prompt_read: 100, output_tokens: 300, prompt_ms: 400, decode_ms: 6000, first_engine_token_s: 0.6, finish: "stop" },
  ],
};

describe("GET /api/inference/* (EPIC-P79)", () => {
  let dir: string;
  let app: FastifyInstance;
  let sessions: SessionManager;
  let tokens: TokenService;
  let token: string;

  async function buildApp(inference?: InferenceTracker): Promise<FastifyInstance> {
    const db = new HubDatabase(":memory:");
    const registry = new AdapterRegistry();
    tokens = new TokenService(db);
    sessions = createSessionManager({
                                    db: db,
                                    events: new EventStore(dir),
                                    adapters: registry,
                                    workers: new ProcessRunner(),
                                  });
    token = tokens.issue("pixel").token;
    return await createHubApp(hubAppDeps({ db,  session: sessions, tokens, registry, ...(inference ? { inference } : {}), auth: { tokens, enforceTailnetIdentity: false } }));
  }

  function tracker(): InferenceTracker {
    return createInferenceTracker(
      {
        httpGet: async (url) => ({
          status: url.endsWith("/metrics") ? 200 : 404,
          ok: url.endsWith("/metrics"),
          text: async () => JSON.stringify(STRATA),
        }),
        readFile: async () => null,
        appendFile: async () => {},
        now: () => new Date("2026-11-21T12:00:00.000Z"),
        logger: { info() {}, warn() {}, error() {} },
      },
      [{ id: "s1", kind: "strata", url: "http://127.0.0.1:8080/metrics", label: "Strata" }],
      { storeFile: join(dir, "requests.jsonl"), windowHours: 24 },
    );
  }

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "ancientvoid-inference-"));
    app = await buildApp();
  });

  afterEach(async () => {
    await sessions.shutdown();
    await app.close();
    await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });

  it("liefert ohne Konfiguration eine leere Quellen-Liste statt Nullen", async () => {
    const res = await app.inject({ method: "GET", url: "/api/inference/sources", headers: { authorization: `Bearer ${token}` } });
    expect(res.statusCode).toBe(200);
    expect(InferenceSourceList.parse(res.json()).quellen).toEqual([]);
  });

  it("listet konfigurierte Quellen mit_contract-konformer Kurzform", async () => {
    const t = tracker();
    const tApp = await buildApp(t);
    await t.tickNow();
    const res = await tApp.inject({ method: "GET", url: "/api/inference/sources", headers: { authorization: `Bearer ${token}` } });
    expect(res.statusCode).toBe(200);
    const liste = InferenceSourceList.parse(res.json());
    expect(liste.quellen.map((q) => q.id)).toEqual(["s1"]);
    expect(liste.quellen[0]?.features.perRequest).toBe(true);
    await tApp.close();
  });

  it("gibt einen Snapshot mit Verteilung und begrenzter Request-Liste zurück", async () => {
    const t = tracker();
    const tApp = await buildApp(t);
    await t.tickNow();
    const res = await tApp.inject({ method: "GET", url: "/api/inference/snapshot?id=s1&fenster=6", headers: { authorization: `Bearer ${token}` } });
    expect(res.statusCode).toBe(200);
    const snap = InferenceSnapshot.parse(res.json());
    expect(snap.kind).toBe("strata");
    expect(snap.fensterH).toBe(6);
    expect(snap.requests.length).toBe(1);
    expect(snap.perf?.schwelleGelesen).toBeGreaterThanOrEqual(0);
    // K5: die Antwort bleibt klein genug für ein Handy
    expect(JSON.stringify(snap).length).toBeLessThan(8_192);
    await tApp.close();
  });

  it("unbekannte Quellen-Id ist ein 404 mit Liste der möglichen Ids, kein Rückfall", async () => {
    const t = tracker();
    const tApp = await buildApp(t);
    await t.tickNow();
    const res = await tApp.inject({ method: "GET", url: "/api/inference/snapshot?id=phantom", headers: { authorization: `Bearer ${token}` } });
    expect(res.statusCode).toBe(404);
    const body = res.json() as { error: string; verfuegbare: string[] };
    expect(body.error).toContain("phantom");
    expect(body.verfuegbare).toEqual(["s1"]);
    await tApp.close();
  });

  it("fehlt das id-Argument, ist die Antwort 400 (kein Raten)", async () => {
    const res = await app.inject({ method: "GET", url: "/api/inference/snapshot", headers: { authorization: `Bearer ${token}` } });
    expect(res.statusCode).toBe(400);
  });

  it("Pool (EPIC-P131 T131.7): ein Konfigurationseintrag wird zu einer Quelle je Modell; Unbekanntes ist 404 mit den evo:*-Ids", async () => {
    const KURZ = (id: string, label: string, zustand: "verfügbar" | "aktiv") => ({ id, label, zustand, grund: null, seit: null, letzt: null, giB: zustand === "aktiv" ? { belegt: 21.8, plan: 24 } : null, kontext: 65536, live: null, laufend: null });
    const liste = { erzeugt: "2026-11-21T12:00:00.000Z", alterS: 0, modelle: [KURZ("gemma-4-12b", "Gemma 4 12B", "verfügbar"), KURZ("muse-glimmer-1.5-30b-uncensored", "Muse Glimmer 1.5 30B", "aktiv")] };
    const t = createInferenceTracker(
      { httpGet: async (url) => ({ status: url.endsWith("/v1/status") ? 200 : 404, ok: url.endsWith("/v1/status"), text: async () => JSON.stringify(liste) }), readFile: async () => null, appendFile: async () => {}, now: () => new Date("2026-11-21T12:00:00.000Z"), logger: { info() {}, warn() {}, error() {} } },
      [{ id: "evo", kind: "pool", url: "http://127.0.0.1:18340", label: "Evo" }],
      { storeFile: join(dir, "requests.jsonl"), windowHours: 24 },
    );
    const tApp = await buildApp(t);
    await t.tickNow();
    const kopf = { authorization: `Bearer ${token}` };
    const quellen = InferenceSourceList.parse((await tApp.inject({ method: "GET", url: "/api/inference/sources", headers: kopf })).json());
    expect(quellen.quellen.map((q) => q.id)).toEqual(["evo:gemma-4-12b", "evo:muse-glimmer-1.5-30b-uncensored"]);
    expect(quellen.quellen[1]?.pool?.zustand).toBe("aktiv");
    const snap = InferenceSnapshot.parse((await tApp.inject({ method: "GET", url: "/api/inference/snapshot?id=evo:gemma-4-12b", headers: kopf })).json());
    expect(snap.kind).toBe("pool");
    expect(snap.pool?.zustand).toBe("verfügbar");
    expect(snap.live).toBeNull();
    const fremd = await tApp.inject({ method: "GET", url: "/api/inference/snapshot?id=evo:phantom", headers: kopf });
    expect(fremd.statusCode).toBe(404);
    expect((fremd.json() as { verfuegbare: string[] }).verfuegbare).toEqual(["evo:gemma-4-12b", "evo:muse-glimmer-1.5-30b-uncensored"]);
    await tApp.close();
  });

  it("Snapshot einer Art, die der Hub nicht kennt, wird ausgeliefert — die Seite rendert aus features (ADR-0184)", async () => {
    // EPIC-P131 T131.2: `kind` ist ein offener Name; ein Adapter unter `xyz` genügt, Vertrag und Route bleiben unverändert.
    const t = createInferenceTracker(
      { httpGet: async () => ({ status: 200, ok: true, text: async () => "" }), readFile: async () => null, appendFile: async () => {}, now: () => new Date("2026-11-21T12:00:00.000Z"), logger: { info() {}, warn() {}, error() {} } },
      [{ id: "x", kind: "xyz", url: "http://x/metrics" }],
      {
        storeFile: join(dir, "requests.jsonl"), windowHours: 24,
        adapter: { xyz: { art: "xyz", async lese() { return { engine: { model: null, version: null, context: null, kvTokens: null, kvResident: null, expertCacheMib: null, maxContext: null, kvQuant: null, expertSlots: null, expertsTotal: null, arenaMib: null, batchSlots: null, drafting: null, spec: null, pcieFrac: null, poolWorkers: null, prefillCap: null, conversationCacheMib: null }, features: { perRequest: false, hardware: false, history: false, totals: false }, live: null, totals: null, cache: null, hardware: null, history: { decodeTokS: [], prefillTokS: [], ramUsedBytes: [] }, requests: [], hints: [] }; } } },
      },
    );
    const tApp = await buildApp(t);
    await t.tickNow();
    const res = await tApp.inject({ method: "GET", url: "/api/inference/snapshot?id=x", headers: { authorization: `Bearer ${token}` } });
    expect(res.statusCode).toBe(200);
    const snap = InferenceSnapshot.parse(res.json());
    expect(snap.kind).toBe("xyz");
    expect(snap.features.perRequest).toBe(false);
    await tApp.close();
  });
});

it("Evo akzeptiert nur Modell-IDs und streamt die feste lokale Brücke", async () => {
  const { default: fastify } = await import("fastify");
  const { registerInferenceRoutes } = await import("../../../src/features/inference/presentation/inference.routes.ts");
  const server = fastify();
  const output = '{"seconds":49}\n{"ready":true}\n';
  registerInferenceRoutes(server, {
    tracker: null, settings: null, pforte: null, readKey: () => { throw Error(); },
    fetch: async (url, init) => {
      expect(url).toBe("http://127.0.0.1:18340/v1/warm");
      expect(init?.body).toBe('{"model":"nemochonk-nano-95b-a7b"}');
      return new Response(output, { headers: { "content-type": "application/x-ndjson" } });
    },
  });
  const start = (model: string) => server.inject({method:"POST",url:"/api/inference/evo",payload:{model}});
  expect((await start("../bad")).statusCode).toBe(400);
  expect((await start("nemochonk-nano-95b-a7b")).body).toBe(output);
  await server.close();
});

it("Evo: lehnt die Brücke vor dem Strom ab oder steht der Weg nicht, steht ihr Satz in der Antwort (BUG-0505)", async () => {
  const satz = "Evo: über den Vermittler nicht erreichbar (Zugänge evo, evo-securesight und evo-qwen sowie den Pool-Dienst auf dem Evo prüfen).";
  let bruecke: typeof globalThis.fetch = async () => { throw Error("ECONNREFUSED"); };
  const server = Fastify();
  registerInferenceRoutes(server, {
    tracker: null, settings: null, pforte: null, readKey: () => { throw Error(); },
    fetch: (input, init) => bruecke(input, init),
  });
  const start = () => server.inject({ method: "POST", url: "/api/inference/evo", payload: { model: "qwen4-35b" } });
  // Antwortet die Brücke nicht, nicht in ihrer Form oder ohne ihren Satz ab „Evo: “, bleibt der Satz des Hubs.
  const hub = { error: "Evo-Brücke oder Modell nicht verfügbar" };
  expect((await start()).json()).toEqual(hub);
  bruecke = async () => new Response("<html>502 Bad Gateway</html>", { status: 502, headers: { "content-type": "text/html" } });
  expect((await start()).json()).toEqual(hub);
  bruecke = async () => new Response(JSON.stringify({ error: "unbekannt" }), { status: 400, headers: { "content-type": "application/json" } });
  expect((await start()).json()).toEqual(hub);
  bruecke = async () => new Response(JSON.stringify({ error: { message: "Evo" } }), { status: 507, headers: { "content-type": "application/json" } });
  expect((await start()).json()).toEqual(hub);
  // 507: Die Brücke lehnt ab, bevor ein Strom lief (etwa „antwortet noch in einer anderen Session“); 502: Der Weg zum Evo steht nicht.
  for (const status of [507, 502]) {
    bruecke = async () => new Response(JSON.stringify({ error: { message: satz } }), { status, headers: { "content-type": "application/json" } });
    const res = await start();
    expect(res.statusCode).toBe(503);
    expect(res.json()).toEqual({ error: satz });
  }
  await server.close();
});
