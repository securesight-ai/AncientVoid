import { vi, afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer, type Server } from "node:http";
import type { EndpointProbe as EndpointProbeView } from "@ancientvoid/contracts";
import type { SessionsService as SessionManager } from "../../../src/features/sessions/application/sessions-service.ts";
import { HubDatabase } from "../../../src/composition/db.ts";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { SettingsStore } from "../../../src/features/sessions/infrastructure/settings-store.ts";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { ProcessRunner } from "@ancientvoid/workers";
import type { FastifyInstance } from "fastify";
import { createHubApp } from "../../../src/composition/app.ts";
import { createSessionManager } from "../../../../../apps/hub/test/support/session-manager.ts";
import { TokenService } from "../../../src/features/identity/infrastructure/tokens.ts";
import { hubAppDeps } from "../../support/hub-app-deps.ts";


/**
 * Verbindungs-Registry über die echte HTTP-Naht (createHubApp + inject):
 * VoidWarden-Verbindungen mit einmalig sichtbarem read-only-Token, Endpoint-
 * Registry mit Hash-only-Schlüsseln, Erreichbarkeits-Check gegen einen lokalen
 * Server, Policy settings.manage (Agenten: deny).
 */
describe("Verbindungs-Registry (Optionen: VoidWarden + Endpoints)", () => {
  let dir: string;
  let app: FastifyInstance;
  let sessions: SessionManager;
  let tokens: TokenService;
  let human: string;
  let agent: string;

  async function call(method: "GET" | "POST" | "PUT" | "DELETE", url: string, token: string, payload?: unknown) {
    const res = await app.inject({ method, url, headers: { authorization: `Bearer ${token}` }, ...(payload !== undefined ? { payload: payload as object } : {}) });
    return { status: res.statusCode, body: res.json() as Record<string, unknown> };
  }

  async function build(withSettings = true, githubTokenFile?: string): Promise<void> {
    const db = new HubDatabase(":memory:");
    tokens = new TokenService(db);
    const registry = new AdapterRegistry();
    sessions = createSessionManager({
                                    db: db,
                                    events: new EventStore(dir),
                                    adapters: registry,
                                    workers: new ProcessRunner(),
                                  });
    const settings = withSettings ? new SettingsStore(db) : undefined;
    app = await createHubApp(hubAppDeps({ session: sessions,
      db, tokens,
      reportServices: [
        { owner: "pixel", kind: "artex", id: "local", statusUrl: "https://example.invalid/health", reportsUrl: "https://example.invalid/reports" },
        { owner: "tablet", kind: "strix", id: "second", statusUrl: "https://example.invalid/check", reportsUrl: "https://example.invalid/archive" },
      ],
      registry,
      auth: { tokens, enforceTailnetIdentity: false },
      projectRoots: [dir],
      // EPIC-P106 T106.71: dieselbe Settings-Instanz für die Route und das Feature (Weg B1).
      ...(settings ? { settings } : {}),
      ...(githubTokenFile ? { forgeTokens: { githubTokenFile } } : {}),
    }));
  }

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "ancientvoid-connections-"));
    await build();
    human = tokens.issue("pixel").token;
    agent = tokens.issue("agent:mcp").token;
  });

  it("P129: persönliche Berichtsdienste bleiben auf die freigegebene Identität beschränkt", async () => {
    const other = tokens.issue("tablet").token;
    const url = "/api/connections/reports";
    expect((await call("GET", url, human)).body).toMatchObject({ choices: [{ id: "local", kind: "artex" }], selected: null });
    expect((await call("PUT", url, other, { id: "local" })).status).toBe(403);
    expect((await call("PUT", url, human, { id: "local", statusUrl: "https://example.invalid" })).status).toBe(400);
    expect((await call("PUT", url, human, { id: "local" })).status).toBe(200);
    expect((await call("GET", url, human)).body).toMatchObject({ selected: "local", reportsUrl: "https://example.invalid/reports" });
    expect((await call("GET", url, other)).body).toMatchObject({ choices: [{ id: "second", kind: "strix" }], selected: null });
    expect((await call("GET", url, agent)).status).toBe(403);
    expect((await call("PUT", url, human, { id: null })).status).toBe(200);
    expect((await call("GET", url, human)).body.selected).toBeNull();
  });

  it("prüft nur den persönlichen Dienst und stoppt bei Trennung und Widerruf", async () => {
    const url = "/api/connections/reports";
    const other = tokens.issue("tablet").token;
    const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(new Response(null, { status: 403 }))
      .mockRejectedValueOnce(new Error("offline"));
    try {
      expect((await call("PUT", url, other, { id: "second" })).status).toBe(200);
      expect((await call("POST", url + "/probe", human, {})).status).toBe(403);
      expect((await call("POST", url + "/probe", other, {})).body).toMatchObject({ id: "second", httpStatus: 403 });
      expect(fetch).toHaveBeenCalledWith("https://example.invalid/check", expect.objectContaining({ redirect: "manual" }));
      expect((await call("POST", url + "/probe", other, {})).body).toMatchObject({ id: "second", httpStatus: null });
      await call("PUT", url, other, { id: null });
      expect((await call("POST", url + "/probe", other, {})).status).toBe(403);
      tokens.revoke("tablet");
      expect((await call("GET", url, other)).status).toBe(401);
      expect(fetch).toHaveBeenCalledTimes(2);
    } finally {
      fetch.mockRestore();
    }
  });

  afterEach(async () => {
    await sessions.shutdown();
    await app.close();
    await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });

  it("ohne Persistenz am Hub antworten alle Verbindungs-Routen ehrlich 501", async () => {
    await sessions.shutdown();
    await app.close();
    await build(false);
    const token = tokens.issue("pixel").token;
    expect((await call("GET", "/api/connections", token)).status).toBe(501);
    expect((await call("POST", "/api/connections/endpoints", token, { name: "x", kind: "llm", baseUrl: "http://x/v1", models: [] })).status).toBe(501);
  });

  it("Policy: Agenten und Displays dürfen die Registry weder lesen noch schreiben (settings.manage)", async () => {
    expect((await call("GET", "/api/connections", agent)).status).toBe(403);
    expect((await call("POST", "/api/connections/voidwarden", agent, { name: "Nyx" })).status).toBe(403);
    const display = tokens.issue("display:kiosk").token;
    expect((await call("GET", "/api/connections", display)).status).toBe(403);
  });

  it("Forge GitHub-Token: ohne konfigurierte Datei ehrlich 422, sonst write-only mit Status", async () => {
    // Ohne forgeTokens-Dep: der Pfad ist nicht konfiguriert — keine stillschweigende Annahme.
    const unconfigured = await call("PUT", "/api/connections/forge/github", human, { token: "github_pat_abcdefghijklmnop" });
    expect(unconfigured.status).toBe(422);
    expect(unconfigured.body.error).toContain("forge.github.tokenFile");
    expect(((await call("GET", "/api/connections", human)).body.forge as { github: { present: boolean } }).github).toMatchObject({ tokenFile: null, present: false });

    // Mit konfigurierter Datei: PUT schreibt die erste Zeile, 0600, nie zurücklesen.
    await sessions.shutdown();
    await app.close();
    const tokenFile = join(dir, "github.txt");
    await build(true, tokenFile);
    const humanToken = tokens.issue("pixel").token;
    const saved = await call("PUT", "/api/connections/forge/github", humanToken, { token: "github_pat_erste_zeile\nangehaengte_zeile" });
    expect(saved.status).toBe(200);
    expect(saved.body).toMatchObject({ ok: true, tokenFile, present: true });
    const { readFileSync, statSync } = await import("node:fs");
    expect(readFileSync(tokenFile, "utf8")).toBe("github_pat_erste_zeile\n");
    expect(statSync(tokenFile).mode & 0o777).toBe(0o600);
    const status = (await call("GET", "/api/connections", humanToken)).body.forge as { github: { tokenFile: string; present: boolean } };
    expect(status.github).toMatchObject({ tokenFile, present: true });
    expect(JSON.stringify(status)).not.toContain("github_pat_erste_zeile"); // Token bleibt write-only
    // Agenten dürfen den Token nicht setzen (settings.manage).
    const agentToken = tokens.issue("agent:mcp").token;
    expect((await call("PUT", "/api/connections/forge/github", agentToken, { token: "github_pat_anderer_token" })).status).toBe(403);
    // Zu kurze/leere Eingaben scheitern laut, überschreiben nichts.
    expect((await call("PUT", "/api/connections/forge/github", humanToken, { token: "kurz" })).status).toBe(400);
    expect(readFileSync(tokenFile, "utf8")).toBe("github_pat_erste_zeile\n");
  });

  it("VoidWarden: Token einmalig sichtbar, liest read-only, Status = letzte Meldung; Erneuern legt still", async () => {
    const created = await call("POST", "/api/connections/voidwarden", human, { name: "Nyx Board", endpoint: "http://pixel:8080" });
    expect(created.status).toBe(201);
    const token = created.body.token as string;
    expect(typeof token).toBe("string");
    expect(created.body.connection).toMatchObject({ name: "Nyx Board", endpoint: "http://pixel:8080", tokenLabel: expect.stringMatching(/^agent:vw-/), lastSeenAt: null });

    // Das Token ist ein echtes: lesen ja …
    expect((await app.inject({ method: "GET", url: "/api/sessions", headers: { authorization: `Bearer ${token}` } })).statusCode).toBe(200);
    // … und die Meldung macht sich als Status bemerkbar (last_used_at).
    const afterUse = (await call("GET", "/api/connections", human)).body.voidwarden as { lastSeenAt: string | null }[];
    expect(afterUse[0]!.lastSeenAt).not.toBeNull();
    // … aber token-verwalten nein (settings/tokens.manage: Agenten deny).
    expect((await app.inject({ method: "POST", url: "/api/tokens", headers: { authorization: `Bearer ${token}` }, payload: { label: "böse" } as object })).statusCode).toBe(403);

    // Nie wieder sichtbar: Listen und erneutes Abfragen tragen kein Token.
    expect(JSON.stringify((await call("GET", "/api/connections", human)).body)).not.toContain(token);

    const rotated = await call("PUT", `/api/connections/voidwarden/${(created.body.connection as { id: string }).id}`, human, { name: "Nyx Board", rotate: true });
    expect(rotated.status).toBe(200);
    const fresh = rotated.body.token as string;
    expect(fresh).not.toBe(token);
    // Altes Token ist tot, das neue liest.
    expect((await app.inject({ method: "GET", url: "/api/sessions", headers: { authorization: `Bearer ${token}` } })).statusCode).toBe(401);
    expect((await app.inject({ method: "GET", url: "/api/sessions", headers: { authorization: `Bearer ${fresh}` } })).statusCode).toBe(200);
  });

  it("VoidWarden: bearbeiten und löschen; Löschen zieht das Token zurück; Obergrenze 16", async () => {
    const a = await call("POST", "/api/connections/voidwarden", human, { name: "Eins" });
    const idA = (a.body.connection as { id: string }).id;
    expect((await call("PUT", `/api/connections/voidwarden/${idA}`, human, { name: "Zwei", endpoint: "http://zwei:9" })).body.connection).toMatchObject({ id: idA, name: "Zwei", endpoint: "http://zwei:9" });
    expect((await call("PUT", "/api/connections/voidwarden/00000000-0000-4000-8000-000000000000", human, { name: "X" })).status).toBe(404);

    for (let i = 0; i < 15; i++) await call("POST", "/api/connections/voidwarden", human, { name: `Füllung ${i}` });
    expect((await call("POST", "/api/connections/voidwarden", human, { name: "Zu viel" })).status).toBe(422);

    const tokenA = a.body.token as string;
    expect((await app.inject({ method: "GET", url: "/api/sessions", headers: { authorization: `Bearer ${tokenA}` } })).statusCode).toBe(200);
    expect((await call("DELETE", `/api/connections/voidwarden/${idA}`, human)).body).toEqual({ ok: true });
    expect((await app.inject({ method: "GET", url: "/api/sessions", headers: { authorization: `Bearer ${tokenA}` } })).statusCode).toBe(401);
    expect((await call("DELETE", `/api/connections/voidwarden/${idA}`, human)).status).toBe(404);
    expect(((await call("GET", "/api/connections", human)).body.voidwarden as unknown[])).toHaveLength(15);
  });

  it("Endpoints: Validierung, Hash-only-Schlüssel, bearbeiten, löschen; Obergrenze 32", async () => {
    expect((await call("POST", "/api/connections/endpoints", human, { name: "X", kind: "llm", baseUrl: "file:///etc/passwd", models: [] })).status).toBe(400);
    expect((await call("POST", "/api/connections/endpoints", human, { name: "X", kind: "telepathie", baseUrl: "http://x/v1", models: [] })).status).toBe(400);

    const created = await call("POST", "/api/connections/endpoints", human, { name: "Gpubox", kind: "llm", baseUrl: "http://100.64.0.10:8100/v1", apiKey: "sk-e2e-streng-geheim", models: ["halogen-qwen", "halogen-qwen"] });
    expect(created.status).toBe(201);
    const id = (created.body.endpoint as { id: string }).id;
    expect(created.body.endpoint).toMatchObject({ name: "Gpubox", kind: "llm", baseUrl: "http://100.64.0.10:8100/v1", hasKey: true, models: ["halogen-qwen"], probe: null });
    // Kein Schlüssel-Material in irgendeiner Antwort — nur hasKey.
    expect(JSON.stringify(created.body)).not.toContain("sk-e2e-streng-geheim");
    const raw = JSON.stringify((await call("GET", "/api/connections", human)).body);
    expect(raw).not.toContain("sk-e2e-streng-geheim");
    expect(raw).not.toContain("apiKeyHash");

    // weglassen behält, null entfernt
    expect((await call("PUT", `/api/connections/endpoints/${id}`, human, { name: "Gpubox", kind: "llm", baseUrl: "http://100.64.0.10:8100/v1", models: ["halogen-qwen"] })).body.endpoint).toMatchObject({ hasKey: true });
    expect((await call("PUT", `/api/connections/endpoints/${id}`, human, { name: "Gpubox", kind: "image", baseUrl: "http://100.64.0.10:8100/v1", apiKey: null, models: [] })).body.endpoint).toMatchObject({ hasKey: false, kind: "image" });

    expect((await call("DELETE", `/api/connections/endpoints/${id}`, human)).body).toEqual({ ok: true });
    expect((await call("PUT", `/api/connections/endpoints/${id}`, human, { name: "X", kind: "llm", baseUrl: "http://x/v1", models: [] })).status).toBe(404);

    for (let i = 0; i < 32; i++) await call("POST", "/api/connections/endpoints", human, { name: `E${i}`, kind: "other", baseUrl: `http://e${i}/v1`, models: [] });
    expect((await call("POST", "/api/connections/endpoints", human, { name: "Zu viel", kind: "other", baseUrl: "http://x/v1", models: [] })).status).toBe(422);
  });

  it("Probe: jede HTTP-Antwort zählt als erreichbar, Netzwerkfehler nicht; Ergebnis bleibt gespeichert", async () => {
    const server: Server = createServer((_req, res) => {
      res.statusCode = 401;
      res.end("no");
    });
    await new Promise<void>((resolveListen) => server.listen(0, "127.0.0.1", resolveListen));
    const port = (server.address() as { port: number }).port;
    // Ein gerade freigegebener Port: garantiert niemand lauscht — ECONNREFUSED statt Fetch-Spec-„bad port“.
    const closedPort = await new Promise<number>((resolvePort) => {
      const probe = createServer();
      probe.listen(0, "127.0.0.1", () => {
        const p = (probe.address() as { port: number }).port;
        probe.close(() => resolvePort(p));
      });
    });
    try {
      const up = await call("POST", "/api/connections/endpoints", human, { name: "Lokal", kind: "llm", baseUrl: `http://127.0.0.1:${port}/v1`, models: [] });
      const upId = (up.body.endpoint as { id: string }).id;
      const probed = await call("POST", `/api/connections/endpoints/${upId}/probe`, human);
      expect((probed.body.endpoint as { probe: EndpointProbeView }).probe).toMatchObject({ ok: true, httpStatus: 401, detail: null });

      const down = await call("POST", "/api/connections/endpoints", human, { name: "Tot", kind: "other", baseUrl: `http://127.0.0.1:${closedPort}/v1`, models: [] });
      const downId = (down.body.endpoint as { id: string }).id;
      const failed = await call("POST", `/api/connections/endpoints/${downId}/probe`, human);
      expect((failed.body.endpoint as { probe: EndpointProbeView }).probe).toMatchObject({ ok: false, httpStatus: null });
      expect((failed.body.endpoint as { probe: EndpointProbeView }).probe.detail).toMatch(/ECONNREFUSED|Zeitüberschreitung/);

      // Nach dem Prüfen steht das Ergebnis auch in der Liste (Persistenz über Requests hinweg).
      const list = (await call("GET", "/api/connections", human)).body.endpoints as { id: string; probe: { ok: boolean } | null }[];
      expect(list.find((e) => e.id === upId)?.probe).toMatchObject({ ok: true, httpStatus: 401 });
      expect(list.find((e) => e.id === downId)?.probe?.ok).toBe(false);
    } finally {
      await new Promise<void>((resolveClose) => server.close(() => resolveClose()));
    }
  });
});
