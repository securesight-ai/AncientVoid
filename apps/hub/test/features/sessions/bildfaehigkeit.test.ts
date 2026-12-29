import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { basicFeatures, type Adapter, type InferenceFaehigkeiten } from "@ancientvoid/contracts";
import { ProcessRunner } from "@ancientvoid/workers";
import { HubDatabase } from "../../../src/composition/db.ts";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { createHubApp } from "../../../src/composition/app.ts";
import { createSessionManager } from "../../support/session-manager.ts";
import { TokenService } from "../../../src/features/identity/infrastructure/tokens.ts";
import { hubAppDeps } from "../../support/hub-app-deps.ts";
import type { HubAppDeps } from "../../../src/composition/app-deps.ts";
import { bilderDesModells, blindAblehnung } from "../../../src/features/sessions/application/bildfaehigkeit.ts";

/**
 * Schritt 7: die Engine meldet Bildfähigkeit je Modell (PR #2047). Der Chat darf ein Bild weder
 * einem blinden Modell geben noch ein sehendes Modell daraus aussperren.
 */
/** Anhangs-Kennung im echten Format: 64 Hex-Zeichen (Vertrag `AttachmentId`). */
const ANHANG = "a".repeat(64);

const GEMELDET: InferenceFaehigkeiten = {
  modelle: [
    { engine: "strata", modell: "qwen-seh", kontextFenster: 262144, bilder: true },
    { engine: "strata", modell: "qwen-blind", kontextFenster: 131072, bilder: false },
    { engine: "museglimmer", modell: "qwen-ungewiss", kontextFenster: null, bilder: null },
  ],
  fehler: [],
  erhobenUm: "2026-12-29T22:30:00.000Z",
};

describe("Bildfähigkeit je Modell (Engine-Meldung)", () => {
  it("erkennt das Modell wieder — nackter Name, Provider-Vorsilbe undpfad", () => {
    expect(bilderDesModells(GEMELDET, "qwen-blind")).toBe("nein");
    expect(bilderDesModells(GEMELDET, "strata/qwen-blind")).toBe("nein");
    expect(bilderDesModells(GEMELDET, "qwen-seh")).toBe("ja");
  });

  it("bleibt bei ungewisser oder fehlender Meldung neutral", () => {
    expect(bilderDesModells(GEMELDET, "qwen-ungewiss")).toBe("unbekannt");
    expect(bilderDesModells(GEMELDET, "ganz-anderes")).toBe("unbekannt");
    expect(bilderDesModells(undefined, "qwen-blind")).toBe("unbekannt");
  });

  it("widerspruch zwischen zwei Engines zählt nicht als Meldung", () => {
    const widerstreit: InferenceFaehigkeiten = {
      modelle: [
        { engine: "strata", modell: "qwen-zwei", kontextFenster: null, bilder: false },
        { engine: "abyss", modell: "qwen-zwei", kontextFenster: null, bilder: true },
      ],
      fehler: [],
      erhobenUm: null,
    };
    expect(bilderDesModells(widerstreit, "qwen-zwei")).toBe("unbekannt");
  });

  it("lehnt nur das blinde Modell ab — mit Grund und Ausweg im Satz", async () => {
    const grund = await blindAblehnung(async () => GEMELDET, "strata/qwen-blind");
    expect(grund).toContain("qwen-blind");
    expect(grund).toContain("sieht keine Bilder");
    expect(await blindAblehnung(async () => GEMELDET, "qwen-seh")).toBeNull();
    expect(await blindAblehnung(async () => GEMELDET, "qwen-ungewiss")).toBeNull();
    expect(await blindAblehnung(undefined, "qwen-blind")).toBeNull();
    expect(await blindAblehnung(async () => { throw new Error("Engine nicht erreichbar"); }, "qwen-blind")).toBeNull();
  });
});

describe("hub route — Anhang bei blindem Modell (Schritt 7)", () => {
  let dir: string;
  let app: FastifyInstance;
  let token: string;

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "ancientvoid-bildfaehigkeit-"));
    const adapter: Adapter = {
      id: "sehend",
      version: "0.0.1",
      capabilities: () => ({
        reasoning: false,
        tools: false,
        cost: false,
        steer: true,
        usage: false,
        nativeDiscovery: "none",
        nativeResume: "none",
        features: basicFeatures({ modelChoice: "start", modelSwitch: true }),
      }),
      async start(_spec, ctx) { return { sessionId: ctx.sessionId }; },
      async steer() { return { ok: true }; },
      async status() { return { state: "healthy" }; },
      async stop() {},
    };
    const db = new HubDatabase(":memory:");
    const registry = new AdapterRegistry();
    registry.register("sehend", () => adapter);
    const sessions = createSessionManager({
      db,
      events: new EventStore(dir),
      adapters: registry,
      workers: new ProcessRunner(),
      dailyCapUsd: null,
      reportingSinks: [],
      observability: {},
      defaultPermissionMode: "auto",
    });
    const tokens = new TokenService(db);
    token = tokens.issue("test-device").token;
    app = await createHubApp(hubAppDeps({
      db,
      session: sessions,
      tokens,
      registry,
      auth: { tokens, enforceTailnetIdentity: false },
      inference: { faehigkeiten: async () => GEMELDET } as unknown as HubAppDeps["inference"],
    }));
  });

  afterAll(async () => {
    await app.close().catch(() => undefined);
    await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });

  const call = (method: "POST", url: string, payload?: Record<string, unknown>) =>
    app.inject({ method, url, headers: { authorization: `Bearer ${token}` }, ...(payload !== undefined ? { payload } : {}) });

  const sitzung = async (modell: string) =>
    ((await call("POST", "/api/sessions", { adapter: "sehend", project: "/tmp", model: modell })).json() as { id: string }).id;

  it("weist den Anhang eines blinden Modells ab, bevor er aufgelöst wird", async () => {
    const id = await sitzung("strata/qwen-blind");
    const abgewiesen = await call("POST", `/api/sessions/${id}/steer`, { kind: "prompt", text: "sieh dir das an", attachmentIds: [ANHANG] });
    expect(abgewiesen.statusCode).toBe(422);
    expect(String((abgewiesen.json() as { detail?: string }).detail)).toContain("sieht keine Bilder");
  });

  it("weist dasselbe Bild beim sehenden Modell nicht wegen Bildfähigkeit ab", async () => {
    const id = await sitzung("qwen-seh");
    const abgewiesen = await call("POST", `/api/sessions/${id}/steer`, { kind: "prompt", text: "sieh dir das an", attachmentIds: [ANHANG] });
    expect(String((abgewiesen.json() as { detail?: string }).detail ?? "")).not.toContain("sieht keine Bilder");
  });

  it("auch der Start mit Anhang bleibt beim blinden Modell hängen", async () => {
    const angelegt = await call("POST", "/api/sessions", { adapter: "sehend", project: "/tmp", model: "qwen-blind", attachmentIds: [ANHANG] });
    expect(angelegt.statusCode).toBe(422);
    expect(String((angelegt.json() as { error?: string }).error)).toContain("sieht keine Bilder");
  });
});
