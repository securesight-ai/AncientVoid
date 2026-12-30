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
import { askFolgefragenModell } from "../../../src/features/sessions/application/ask-folgefragen-model.ts";
import { fensterAnsatz, folgefragenAusText, letzteFrageUndAntwort, sitzungRuht } from "../../../src/features/sessions/domain/folgefragen-zeilen.ts";
import type { TitleModelConfig } from "../../../src/features/sessions/application/ports.ts";

/**
 * Schritt 9, erster Teil: nennt eine Antwort keine Weiterfragen, darf der Hub eine kurze
 * Zusatzanfrage nachschieben — mit fester Form, kurzer Frist und nur bei ruhender Sitzung.
 */
function konfiguration(antwort: string, opts: { ok?: boolean; verzoegereMs?: number } = {}): { cfg: TitleModelConfig; anrufe: string[] } {
  const anrufe: string[] = [];
  const cfg: TitleModelConfig = {
    url: "http://127.0.0.1:9/v1",
    model: "hilfe",
    fetch: (async (url: string, init?: { signal?: AbortSignal }) => {
      anrufe.push(url);
      if (opts.verzoegereMs) {
        // echte Netzfunktion bricht ab, wenn das Signal abbricht — ebenso hier, sonst wäre die Frist blind
        await new Promise<void>((resolve, ablehnen) => {
          const timer = setTimeout(resolve, opts.verzoegereMs);
          init?.signal?.addEventListener("abort", () => {
            clearTimeout(timer);
            ablehnen(new Error("abgebrochen"));
          });
        });
      }
      return {
        ok: opts.ok ?? true,
        json: async () => ({ choices: [{ message: { content: antwort } }] }),
      } as unknown as Response;
    }) as typeof fetch,
  };
  return { cfg, anrufe };
}

describe("Feste Form der Zusatzanfrage (Schritt 9)", () => {
  it("macht aus Aufzaehlungen nackte Saetze — hoechstens drei", () => {
    const text = `1. Wird die Rolle auch im Hub geprueft?\n- Pruefen wir die Rolle im Hub?\n"* Pruefen wir die Rolle im Hub? "\n2. Und die Flaeche?\n3. Was kostet die dritte Frage?\n4. Die vierte faellt weg\nkurz`;
    const texte = folgefragenAusText(text);
    expect(texte).toHaveLength(3);
    expect(texte[0]).toBe("Wird die Rolle auch im Hub geprueft?");
    expect(texte[1]).toBe("Pruefen wir die Rolle im Hub?");
    expect(texte[2]).toBe("Und die Flaeche?");
  });

  it("laesst Nummer, Aufzaehlung und Anfuhrungszeichen weg", () => {
    expect(folgefragenAusText("• „Wird die Rolle geprueft?“")).toEqual(["Wird die Rolle geprueft?"]);
  });

  it("wirft doppelte und zu kurze Zeilen weg", () => {
    expect(folgefragenAusText("Wird die Rolle geprueft?\nwird die Rolle geprueft?\nzu kurz")).toEqual(["Wird die Rolle geprueft?"]);
  });

  it("sucht die letzte Frage vor der letzten Antwort", () => {
    const ereignisse = [
      { type: "user", seq: 1, payload: { text: "alte Frage" } },
      { type: "assistant", seq: 2, payload: { text: "alte Antwort" } },
      { type: "user", seq: 3, payload: { text: "neue Frage" } },
      { type: "tool_use", seq: 4, payload: {} },
      { type: "assistant", seq: 5, payload: { text: "  " } },
      { type: "assistant", seq: 6, payload: { text: "neue Antwort" } },
    ];
    expect(letzteFrageUndAntwort(ereignisse)).toEqual({ frage: "neue Frage", antwort: "neue Antwort", antwortFolge: 6 });
    expect(letzteFrageUndAntwort([{ type: "user", seq: 1, payload: { text: "nur eine Frage" } }])).toBeNull();
    expect(letzteFrageUndAntwort([{ type: "assistant", seq: 2, payload: { text: "ohne Frage zuvor" } }])).toBeNull();
  });

  it("laesst nur ruhende Sitzungen zu", () => {
    expect(sitzungRuht("idle")).toBe(true);
    expect(sitzungRuht(undefined)).toBe(true);
    expect(sitzungRuht("working")).toBe(false);
    expect(sitzungRuht("queued")).toBe(false);
    expect(sitzungRuht("waiting_approval")).toBe(false);
    expect(sitzungRuht("stopped")).toBe(true);
    expect(sitzungRuht("parked")).toBe(true);
  });

  it("holt drei Weiterfragen und meldet die Pforten-Adresse", async () => {
    const { cfg, anrufe } = konfiguration("1. Wird die Rolle geprueft?\n- Prueft die Flaeche mit?\n3. Was fehlt noch?");
    expect(await askFolgefragenModell(cfg, "Frage", "Antwort")).toEqual([
      "Wird die Rolle geprueft?",
      "Prueft die Flaeche mit?",
      "Was fehlt noch?",
    ]);
    expect(anrufe).toEqual(["http://127.0.0.1:9/v1/chat/completions"]);
  });

  it("gibt nichts zurueck, wenn das Modell schweigt, fehlschlaegt oder zu spaet ist", async () => {
    expect(await askFolgefragenModell(konfiguration("").cfg, "Frage", "Antwort")).toEqual([]);
    expect(await askFolgefragenModell(konfiguration("egal", { ok: false }).cfg, "Frage", "Antwort")).toEqual([]);
    expect(await askFolgefragenModell(konfiguration("Wird die Rolle geprueft?", { verzoegereMs: 60 }).cfg, "Frage", "Antwort", 5)).toEqual([]);
  });
});

describe("hub route — eine Zusatzanfrage je Antwort (Schritt 9)", () => {
  let dir: string;
  let app: FastifyInstance;
  let token: string;
  let ereignisse: EventStore;
  const anrufe: string[] = [];

  const ruhr: Adapter = {
    id: "ruhig",
    version: "0.0.1",
    capabilities: () => ({
      reasoning: false, tools: false, cost: false, steer: true, usage: false,
      nativeDiscovery: "none", nativeResume: "none", features: basicFeatures({ modelChoice: "start", modelSwitch: true }),
    }),
    async start(_spec, ctx) { return { sessionId: ctx.sessionId }; },
    async steer() { return { ok: true }; },
    async status() { return { state: "healthy" }; },
    async stop() {},
  };

  const hilfsModell = {
    url: "http://127.0.0.1:9/v1",
    model: "hilfe",
    fetch: (async () => {
      anrufe.push("http://127.0.0.1:9/v1/chat/completions");
      return {
        ok: true,
        json: async () => ({ choices: [{ message: { content: "1. Wird die Rolle auch im Hub geprueft?\n- Prueft die Flaeche mit?\n3. Was fehlt an der Pruefung?" } }] }),
      } as unknown as Response;
    }) as typeof fetch,
  };

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "ancientvoid-folgefragen-"));
    const db = new HubDatabase(":memory:");
    const registry = new AdapterRegistry();
    registry.register("ruhig", () => ruhr);
    ereignisse = new EventStore(dir);
    const sessions = createSessionManager({
      db, events: ereignisse, adapters: registry, workers: new ProcessRunner(),
      dailyCapUsd: null, reportingSinks: [], observability: {}, defaultPermissionMode: "auto",
    });
    const tokens = new TokenService(db);
    token = tokens.issue("test-device").token;
    app = await createHubApp(hubAppDeps({ db, session: sessions, tokens, registry, auth: { tokens, enforceTailnetIdentity: false }, assistantModel: hilfsModell }));
  });

  afterAll(async () => {
    await app.close().catch(() => undefined);
    await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });

  const sitzung = async () =>
    ((await app.inject({ method: "POST", url: "/api/sessions", headers: { authorization: `Bearer ${token}` }, payload: { adapter: "ruhig", project: "/tmp" } })).json() as { id: string }).id;

  it("schiebt eine Zusatzanfrage nach — hoechstens einmal je Antwort", async () => {
    const id = await sitzung();
    // eine frische Sitzung arbeitet noch; die Zusatzanfrage wartet, bis sie ruht
    await app.inject({ method: "POST", url: `/api/sessions/${id}/stop`, headers: { authorization: `Bearer ${token}` } });
    await ereignisse.append(id, [
      { id: "e1", sessionId: id, seq: 1, ts: new Date().toISOString(), type: "user", summary: "Frage", payload: { text: "Wie wird die Rolle geprueft?" } },
      { id: "e2", sessionId: id, seq: 2, ts: new Date().toISOString(), type: "assistant", summary: "Antwort", payload: { text: "Indem der Hub die Rolle nachschlaegt." } },
    ] as never);
    const erste = await app.inject({ method: "POST", url: `/api/sessions/${id}/followups`, headers: { authorization: `Bearer ${token}` } });
    expect(erste.statusCode).toBe(200);
    expect(erste.json().folgefragen).toEqual([
      "Wird die Rolle auch im Hub geprueft?",
      "Prueft die Flaeche mit?",
      "Was fehlt an der Pruefung?",
    ]);
    expect(anrufe.length).toBe(1);
    const zweite = await app.inject({ method: "POST", url: `/api/sessions/${id}/followups`, headers: { authorization: `Bearer ${token}` } });
    expect(zweite.json().folgefragen).toHaveLength(3);
    expect(anrufe.length).toBe(1); // dieselbe Antwort fragt das Hilfsmodell nicht ein zweites Mal
  });

  it("fragt nicht, wenn die Sitzung arbeitet, und nicht ohne Hilfsmodell", async () => {
    const id = await sitzung();
    const antwort = await app.inject({ method: "POST", url: `/api/sessions/${id}/followups`, headers: { authorization: `Bearer ${token}` } });
    expect(["sitzung-beschaeftigt", "keine-abgeschlossene-antwort"]).toContain(antwort.json().grund);
    expect(antwort.json().folgefragen).toEqual([]);
  });
});

describe("Prüffenster der Zusatzanfrage (Review-Fund 1)", () => {
  it("setzt das Fenster am Ende der Unterhaltung an, nicht am Anfang", () => {
    // 7453 Folgen (dieses Gespräch) und ein Fenster von 500: gesucht wird die letzte Antwort.
    expect(fensterAnsatz(7453, 500)).toBe(6953);
    expect(fensterAnsatz(120, 500)).toBe(0);
    expect(fensterAnsatz(0, 500)).toBe(0);
    expect(fensterAnsatz(Number.NaN, 500)).toBe(0);
  });
});
