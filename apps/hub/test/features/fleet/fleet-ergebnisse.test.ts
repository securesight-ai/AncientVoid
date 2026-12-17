import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdirSync, writeFileSync } from "node:fs";
import { existsSync } from "node:fs";
import { mkdtemp, mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { basicFeatures, type Adapter } from "@ancientvoid/contracts";
import type { SessionsService as SessionManager } from "../../../src/features/sessions/application/sessions-service.ts";
import { HubDatabase } from "../../../src/composition/db.ts";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { SettingsStore } from "../../../src/features/sessions/infrastructure/settings-store.ts";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { collectArtifacts, snapshotArtifact, namedPathsOfText, relativeHint, writtenPathsOfToolUse } from "../../../src/composition/artifacts.ts";
import { TokenService } from "../../../src/features/identity/infrastructure/tokens.ts";
import { ProcessRunner } from "@ancientvoid/workers";
import { createHubApp } from "../../../src/composition/app.ts";
import { createSessionManager } from "../../../../../apps/hub/test/support/session-manager.ts";
import { extractText } from "../../../src/features/attachments/infrastructure/extract.ts";
import { createAttachmentsFeature, defaultAttachmentsIo } from "../../../src/features/attachments/index.ts";
import { hubAppDeps } from "../../support/hub-app-deps.ts";


/**
 * EPIC-P92 T92.8: Eine Session auf einem fremden Host — die Karte zeigt ihre Ergebnisse, und
 * die Bytes kommen über die Fleet-Strecke: Ereignisse über den Strom, die Datei über die
 * Code-Routen, der Snapshot über die Anhang-Route. Alles über die Allowlist, nichts Neues.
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

interface Hub {
  app: Awaited<ReturnType<typeof createHubApp>>;
  url: string;
  token: string;
  dir: string;
  sessions: SessionManager;
}

async function hub(hostId: string): Promise<Hub> {
  const dir = await mkdtemp(join(tmpdir(), `av-p92-fleet-${hostId}-`));
  const db = new HubDatabase(":memory:");
  const registry = new AdapterRegistry();
  registry.register("schreiber", () => schreiberAdapter(), {});
  const attachments = createAttachmentsFeature({ db: db, dataDir: join(dir, "attachments"), extractOptions: () => ({}), extractor: { extractText }, io: defaultAttachmentsIo() }).api;
  const sessions = createSessionManager({
    db,
    events: new EventStore(dir),
    adapters: registry,
    workers: new ProcessRunner(),
      artifactHelpers: { namedPathsOfText, writtenPathsOfToolUse, relativeHint },
    artifacts: { collect: collectArtifacts, snapshot: (input) => snapshotArtifact({ attachments, ...input }) },
  });
  const tokens = new TokenService(db);
  const token = tokens.issue("phone").token;
  const app = await createHubApp(hubAppDeps({ db,  session: sessions, tokens, registry, auth: { tokens, enforceTailnetIdentity: false }, hostId, projectRoots: [], attachments, settings: new SettingsStore(db) }));
  await app.listen({ port: 0, host: "127.0.0.1" });
  return { app, url: `http://127.0.0.1:${(app.server.address() as { port: number }).port}`, token, dir, sessions };
}

async function bis<T>(holen: () => Promise<T | undefined>, was: string): Promise<T> {
  const ende = Date.now() + 6000;
  for (;;) {
    const wert = await holen();
    if (wert !== undefined) return wert;
    if (Date.now() > ende) throw new Error(`Timeout: ${was}`);
    await new Promise((r) => setTimeout(r, 30));
  }
}

describe("Ergebnisse einer Session auf fremdem Host über die Fleet-Strecke (EPIC-P92 T92.8)", () => {
  let home: Hub;
  let peer: Hub;

  beforeAll(async () => {
    home = await hub("cachyos-ai");
    peer = await hub("kaisgamingdesk");
    const invite = await peer.app.inject({ method: "POST", url: "/api/fleet/invites", headers: { authorization: `Bearer ${peer.token}` }, payload: {} });
    const paired = await home.app.inject({ method: "POST", url: "/api/fleet/peers", headers: { authorization: `Bearer ${home.token}`, "content-type": "application/json" }, payload: JSON.stringify({ url: peer.url, code: (invite.json() as { code: string }).code }) });
    expect(paired.statusCode).toBe(201);
  });

  afterAll(async () => {
    for (const h of [home, peer]) {
      await h.sessions.shutdown();
      await h.app.close().catch(() => undefined);
      if (existsSync(h.dir)) await rm(h.dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });

  it("Karte, Datei und Snapshot der Peer-Session sind vom Heim-Hub aus erreichbar", async () => {
    const projekt = join(peer.dir, "projekt");
    await mkdir(projekt, { recursive: true });
    const durchHome = (method: "GET" | "POST", pfad: string, payload?: unknown) =>
      home.app.inject({ method, url: `/api/hosts/kaisgamingdesk${pfad}`, headers: { authorization: `Bearer ${home.token}`, ...(payload ? { "content-type": "application/json" } : {}) }, ...(payload ? { payload: JSON.stringify(payload) } : {}) });

    const created = await durchHome("POST", "/sessions", { adapter: "schreiber", project: projekt, prompt: "Erstell mir ein Chart" });
    expect(created.statusCode).toBe(201);
    const id = (created.json() as { id: string }).id;

    const ereignisse = async () => (await durchHome("GET", `/sessions/${id}/events?limit=1000`).then((r) => r.json())) as { payload: Record<string, unknown> }[];
    const gespeichert = await bis(async () => (await ereignisse()).find((e) => kindOf(e) === "session.artifact_saved"), "Snapshot auf dem Peer");
    const artefakt = (await ereignisse()).find((e) => kindOf(e) === "session.artifacts");
    expect(artefakt?.payload).toMatchObject({ kind: "session.artifacts" });
    expect(((artefakt?.payload as { artifacts: { path: string }[] }).artifacts ?? []).map((a) => a.path)).toContain("output/chart.png");

    // Die Datei im Arbeitsordner des Peers — über die gleiche Rohroute wie zu Hause.
    const roh = await durchHome("GET", `/code/raw?session=${encodeURIComponent(id)}&path=${encodeURIComponent("output/zweites.png")}`);
    expect(roh.statusCode).toBe(200);
    expect(roh.headers["content-type"]).toBe("image/png");
    expect(Buffer.from(roh.rawPayload).equals(PNG)).toBe(true);

    // Der Snapshot liegt im Anhang-Speicher des Peers — Betrachter und Bytes über die Fleet-Strecke.
    const attachmentId = (gespeichert.payload as { attachmentId: string }).attachmentId;
    const meta = await durchHome("GET", `/code/meta?attachment=${attachmentId}&path=${attachmentId}`);
    expect(meta.statusCode).toBe(200);
    expect(meta.json()).toMatchObject({ path: attachmentId, family: "image", revision: attachmentId });
    const bytes = await durchHome("GET", `/attachments/${attachmentId}/content`);
    expect(bytes.statusCode).toBe(200);
    expect(Buffer.from(bytes.rawPayload).equals(PNG)).toBe(true);

    // Sichern auf Zuruf läuft auf dem Peer — und nur dort wird geschrieben.
    const aufZuruf = await durchHome("POST", `/sessions/${id}/artifacts`, { path: "output/zweites.png" });
    expect(aufZuruf.statusCode).toBe(200);
    const zweite = (aufZuruf.json() as { attachmentId: string }).attachmentId;
    expect(zweite).toMatch(/^[a-f0-9]{64}$/);
    expect(peer.sessions.list().some((s) => s.id === id)).toBe(true);
    expect(home.sessions.list().some((s) => s.id === id)).toBe(false);
  });
});
