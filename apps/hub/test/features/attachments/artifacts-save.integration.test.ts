import { createApprovalService } from "../../../src/features/approvals/index.ts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdirSync, writeFileSync } from "node:fs";
import { mkdtemp, mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { basicFeatures, policyFor, type Adapter } from "@ancientvoid/contracts";
import type { SessionsService as SessionManager } from "../../../src/features/sessions/application/sessions-service.ts";
import { HubDatabase } from "../../../src/composition/db.ts";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { SettingsStore } from "../../../src/features/sessions/infrastructure/settings-store.ts";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { collectArtifacts, snapshotArtifact, namedPathsOfText, relativeHint, writtenPathsOfToolUse } from "../../../src/composition/artifacts.ts";
import { TokenService } from "../../../src/features/identity/infrastructure/tokens.ts";
import { ProcessRunner } from "@ancientvoid/workers";
import type { FastifyInstance } from "fastify";
import { createHubApp } from "../../../src/composition/app.ts";
import { operationOf } from "../../../src/composition/policy-operations.ts";
import { createSessionManager } from "../../../../../apps/hub/test/support/session-manager.ts";
import { extractText } from "../../../src/features/attachments/infrastructure/extract.ts";
import type { AttachmentApi } from "../../../src/features/attachments/application/api.ts";
import { createAttachmentsFeature } from "../../../src/features/attachments/index.ts";
import { hubAppDeps } from "../../support/hub-app-deps.ts";


/**
 * EPIC-P92 T92.7: `POST /api/sessions/:id/artifacts` — der Mensch sichert ein Ergebnis über die
 * Karte, ein Agent stellt den Antrag (Policy artifacts.save: approve), die Freigabe führt ihn aus.
 * Der Hub sichert Benanntes nach dem Zug selbst. Grenzen (Schlüsseldatei, außerhalb) mit Grund.
 */
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==", "base64");
const kindOf = (e: { payload: Record<string, unknown> }): unknown => e.payload.kind;

function schreiberAdapter(): Adapter {
  return {
    id: "schreiber",
    version: "0.0.1",
    capabilities: () => ({ reasoning: false, tools: true, cost: false, steer: true, usage: false, nativeDiscovery: "none", nativeResume: "none", features: basicFeatures({ followUp: true, interrupt: true }) }),
    async start(_spec, ctx) {
      ctx.turn?.("working");
      mkdirSync(join(ctx.workdir, "output"), { recursive: true });
      writeFileSync(join(ctx.workdir, "output/chart.png"), PNG);
      writeFileSync(join(ctx.workdir, "output/zweites.png"), PNG);
      // Bewusst gespaltet — check-secrets darf den Test-Fake nicht finden (Vorbild scripts/check-secrets.test.mjs)
      writeFileSync(join(ctx.workdir, "output/site.pem"), "-----BEGIN PRIVATE " + "KEY-----\n");
      ctx.emit({ type: "assistant", summary: "Fertig", payload: { text: "Siehe [Chart](output/chart.png)." } });
      ctx.turn?.("idle");
      return { sessionId: ctx.sessionId };
    },
    async steer() {
      return { ok: true };
    },
    async status() {
      return { state: "healthy" };
    },
    async stop() {},
  };
}

async function bis<T>(holen: () => Promise<T | undefined>, was: string): Promise<T> {
  const ende = Date.now() + 5000;
  for (;;) {
    const wert = await holen();
    if (wert !== undefined) return wert;
    if (Date.now() > ende) throw new Error(`Timeout: ${was}`);
    await new Promise((r) => setTimeout(r, 25));
  }
}

describe("Ergebnis sichern: Route, Policy, Freigabe (EPIC-P92 T92.7)", () => {
  let dir: string;
  let app: FastifyInstance;
  let sessions: SessionManager;
  let attachments: AttachmentApi;
  let token: string;
  let agentToken: string;
  let sessionId: string;

  const post = (url: string, body: unknown, tok = token) =>
    app.inject({ method: "POST", url, headers: { authorization: `Bearer ${tok}`, "content-type": "application/json" }, payload: JSON.stringify(body) });
  const get = (url: string, tok = token) => app.inject({ method: "GET", url, headers: { authorization: `Bearer ${tok}` } });
  const ereignisse = async () => (await get(`/api/sessions/${sessionId}/events?limit=1000`).then((r) => r.json())) as { seq: number; payload: Record<string, unknown> }[];

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "av-p92-save-"));
    const db = new HubDatabase(":memory:");
    const registry = new AdapterRegistry();
    registry.register("schreiber", () => schreiberAdapter(), {});
    const tokens = new TokenService(db);
    token = tokens.issue("pixel").token;
    agentToken = tokens.issue("agent:pi").token;
    attachments = createAttachmentsFeature({ db: db, dataDir: join(dir, "attachments"), extractOptions: () => ({}), extractor: { extractText }}).api;
    const approvals = createApprovalService(db);
    sessions = createSessionManager({
      db,
      events: new EventStore(dir),
      adapters: registry,
      workers: new ProcessRunner(),
      artifactHelpers: { namedPathsOfText, writtenPathsOfToolUse, relativeHint },
      artifacts: { collect: collectArtifacts, snapshot: (input) => snapshotArtifact({ attachments, ...input }) },
      // BUG-0443: nur dieser Ordner liegt außerhalb des Arbeitsordners und ist freigegeben.
      artifactImportRoots: [join(dir, "freigabe")],
      toolPermissions: { approvals, timeoutMs: 1000 },
    });
    app = await createHubApp(hubAppDeps({ db,  session: sessions, tokens, registry, approvals, auth: { tokens, enforceTailnetIdentity: false }, hostId: "testhost", projectRoots: [], attachments, settings: new SettingsStore(db) }));
    await app.listen({ port: 0, host: "127.0.0.1" });
    const projekt = join(dir, "projekt");
    await mkdir(projekt, { recursive: true });
    const created = await app.inject({ method: "POST", url: "/api/sessions", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, payload: JSON.stringify({ adapter: "schreiber", project: projekt, prompt: "Erstell mir ein Chart" }) });
    sessionId = ((await created.json()) as { id: string }).id;
  });

  afterEach(async () => {
    await sessions.shutdown();
    await app.close().catch(() => undefined);
    // Der Hub räumt nach dem Schließen noch asynchron in dir ein; ein nacktes rm lief
    // auf dem Runner schon zweimal in ENOTEMPTY — also mit Wiederholung, nicht als Flake melden.
    await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  });

  it("Policy: die Route ist gemappt auf artifacts.save; Mensch und Flotte tun, Agent stellt Antrag", () => {
    expect(operationOf("POST", "/api/sessions/abc/artifacts", { path: "output/a.png" })).toBe("artifacts.save");
    expect(policyFor("artifacts.save", "pixel")).toBe("allow");
    expect(policyFor("artifacts.save", "fleet:home")).toBe("allow");
    expect(policyFor("artifacts.save", "agent:pi")).toBe("approve");
    expect(policyFor("artifacts.save", "display:flur")).toBe("deny");
  });

  it("der Hub sichert Benanntes nach dem Zug; der Mensch sichert ein Weiteres über die Route — mit Herkunft im Datensatz", async () => {
    const automatisch = await bis(async () => (await ereignisse()).find((e) => kindOf(e) === "session.artifact_saved"), "automatischer Snapshot");
    const autoId = (automatisch.payload as { attachmentId: string }).attachmentId;
    expect(automatisch.payload).toMatchObject({ path: "output/chart.png" });
    expect((await (await get(`/api/attachments/${autoId}`)).json()) as Record<string, unknown>).toMatchObject({ name: "chart.png", origin: "agent", source: { sessionId, path: "output/chart.png" } });
    // Die Bytes sind über die Anhang-Route mit denselben Garantien erreichbar.
    expect((await get(`/api/attachments/${autoId}/content`)).rawPayload.equals(PNG)).toBe(true);

    const res = await post(`/api/sessions/${sessionId}/artifacts`, { path: "output/zweites.png" });
    expect(res.statusCode).toBe(200);
    const body = (await res.json()) as { ok: boolean; attachmentId: string };
    expect(body.ok).toBe(true);
    const event = await bis(async () => (await ereignisse()).find((e) => kindOf(e) === "session.artifact_saved" && e.payload.path === "output/zweites.png"), "Snapshot auf Zuruf");
    expect(event.payload).toMatchObject({ attachmentId: body.attachmentId, actor: "pixel" });
  });

  it("Grenzen mit Grund: Schlüsseldatei, außerhalb, unbekannte Session, kaputter Körper", async () => {
    await bis(async () => (await ereignisse()).find((e) => kindOf(e) === "session.artifact_saved"), "automatischer Snapshot");
    const schluessel = await post(`/api/sessions/${sessionId}/artifacts`, { path: "output/site.pem" });
    expect(schluessel.statusCode).toBe(422);
    expect(((await schluessel.json()) as { detail: string }).detail).toMatch(/Schlüsseldatei/);
    expect((await post(`/api/sessions/${sessionId}/artifacts`, { path: "/etc/passwd" })).statusCode).toBe(422);
    expect((await post(`/api/sessions/${sessionId}/artifacts`, { path: "output/../projekt/x" })).statusCode).toBe(422);
    expect((await post(`/api/sessions/${sessionId}/artifacts`, { path: "output/weg.png" })).statusCode).toBe(422);
    expect((await post("/api/sessions/unbekannt/artifacts", { path: "output/a.png" })).statusCode).toBe(404);
    expect((await post(`/api/sessions/${sessionId}/artifacts`, {})).statusCode).toBe(400);
  });

  it("BUG-0443: ein Bild aus einer freigegebenen Wurzel wird Anhang der Session — was nicht freigegeben ist, bleibt draußen", async () => {
    const freigabe = join(dir, "freigabe");
    await mkdir(freigabe, { recursive: true });
    writeFileSync(join(freigabe, "render.png"), PNG);
    const res = await post(`/api/sessions/${sessionId}/artifacts`, { path: join(freigabe, "render.png") });
    expect(res.statusCode).toBe(200);
    const body = (await res.json()) as { ok: boolean; attachmentId: string };
    expect(body.ok).toBe(true);
    const ereignis = await bis(
      async () => (await ereignisse()).find((e) => kindOf(e) === "session.artifact_saved" && e.payload.attachmentId === body.attachmentId),
      "Snapshot aus der freigegebenen Wurzel",
    );
    expect(ereignis.payload).toMatchObject({ path: "render.png", actor: "pixel" });
    expect((await get(`/api/attachments/${body.attachmentId}/content`)).rawPayload.equals(PNG)).toBe(true);

    // Dieselbe Datei einen Ordner weiter: keine Freigabe, kein Zugang — mit Grund, nicht still.
    const anderswo = join(dir, "andere-repos", "render.png");
    await mkdir(join(dir, "andere-repos"), { recursive: true });
    writeFileSync(anderswo, PNG);
    const ablehnung = await post(`/api/sessions/${sessionId}/artifacts`, { path: anderswo });
    expect(ablehnung.statusCode).toBe(422);
    expect(((await ablehnung.json()) as { detail: string }).detail).toMatch(/weder im Arbeitsordner dieser Session noch in einer freigegebenen Wurzel/);
  });

  it("ein Agent stellt den Antrag; nach der Freigabe läuft dieselbe Tat — das Ereignis nennt, wer sie freigegeben hat", async () => {
    const antrag = await post(`/api/sessions/${sessionId}/artifacts`, { path: "output/zweites.png" }, agentToken);
    expect(antrag.statusCode).toBe(202);
    const approvalId = ((await antrag.json()) as { approvalId: string }).approvalId;
    expect((await ereignisse()).some((e) => kindOf(e) === "session.artifact_saved" && e.payload.path === "output/zweites.png")).toBe(false);
    const ack = await sessions.applyApproved(approvalId, "pixel");
    expect(ack.ok).toBe(true);
    const event = await bis(async () => (await ereignisse()).find((e) => kindOf(e) === "session.artifact_saved" && e.payload.path === "output/zweites.png"), "Snapshot nach Freigabe");
    // Wie bei allen Agenten-Anträgen: das Ereignis nennt den freigebenden Menschen; der Antragsteller steht in der Freigabe.
    expect(event.payload).toMatchObject({ actor: "pixel" });
    // Ein zweiter Aufruf derselben Freigabe läuft nicht noch einmal.
    expect((await sessions.applyApproved(approvalId, "pixel")).ok).toBe(false);
  });
});
