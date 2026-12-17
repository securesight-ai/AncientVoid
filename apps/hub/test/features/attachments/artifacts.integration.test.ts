import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdirSync, writeFileSync } from "node:fs";
import { mkdtemp, mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { basicFeatures, type Adapter, type NormalizedEvent } from "@ancientvoid/contracts";
import { HubDatabase } from "../../../src/composition/db.ts";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { collectArtifacts, namedPathsOfText, relativeHint, writtenPathsOfToolUse } from "../../../src/composition/artifacts.ts";
import { TokenService } from "../../../src/features/identity/infrastructure/tokens.ts";
import { ProcessRunner } from "@ancientvoid/workers";
import { createHubApp } from "../../../src/composition/app.ts";
import { createSessionManager } from "../../../../../apps/hub/test/support/session-manager.ts";
import { extractText } from "../../../src/features/attachments/infrastructure/extract.ts";
import { createAttachmentsFeature, defaultAttachmentsIo } from "../../../src/features/attachments/index.ts";
import { hubAppDeps } from "../../support/hub-app-deps.ts";


/**
 * EPIC-P92 T92.3: durch den ganzen Hub — Session über REST, Datei im Arbeitsordner,
 * Zugende, `session.artifacts` im normalen Ereignis-Strom (das ist, was die PWA liest).
 * Der Adapter ist ein persistenter Worker, der sein Zugende selbst meldet.
 */

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==", "base64");
const kindOf = (e: { payload: Record<string, unknown> }): unknown => e.payload.kind;

function schreiberAdapter(): Adapter {
  const zug = (ctx: Parameters<Adapter["start"]>[1]): void => {
    ctx.turn?.("working");
    mkdirSync(join(ctx.workdir, "output"), { recursive: true });
    writeFileSync(join(ctx.workdir, "output/chart.png"), PNG);
    ctx.emit({ type: "assistant", summary: "Fertig", payload: { text: "Fertig: [Chart](output/chart.png)" } });
    ctx.turn?.("idle");
  };
  return {
    id: "schreiber",
    version: "0.0.1",
    capabilities: () => ({ reasoning: false, tools: true, cost: false, steer: true, usage: false, nativeDiscovery: "none", nativeResume: "none", features: basicFeatures({ followUp: true, interrupt: true }) }),
    async start(_spec, ctx) {
      zug(ctx);
      return { sessionId: ctx.sessionId };
    },
    async steer() {
      return { ok: false, detail: "schreiber nimmt keine Eingabe an" };
    },
    async status() {
      return { state: "healthy" };
    },
    async stop() {},
  };
}

describe("Ergebnisse am Zugende über den Hub (EPIC-P92 T92.3)", () => {
  let dir: string;
  let app: Awaited<ReturnType<typeof createHubApp>>;
  let baseUrl: string;
  let token: string;
  const cleanup: (() => Promise<void>)[] = [];

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "av-p92-hub-"));
    const db = new HubDatabase(":memory:");
    const store = new EventStore(dir);
    const registry = new AdapterRegistry();
    registry.register("schreiber", () => schreiberAdapter(), {});
    const sessions = createSessionManager({ db: db, events: store, adapters: registry, workers: new ProcessRunner(), artifactHelpers: { namedPathsOfText, writtenPathsOfToolUse, relativeHint }, artifacts: { collect: collectArtifacts } });
    const tokens = new TokenService(db);
    token = tokens.issue("phone").token;
    const attachments = createAttachmentsFeature({ db: db, dataDir: join(dir, "attachments"), extractOptions: () => ({}), extractor: { extractText }, io: defaultAttachmentsIo() }).api;
    app = await createHubApp(hubAppDeps({ db,  session: sessions, tokens, registry, auth: { tokens, enforceTailnetIdentity: false }, hostId: "testhost", projectRoots: [], attachments }));
    await app.listen({ port: 0, host: "127.0.0.1" });
    baseUrl = `http://127.0.0.1:${(app.server.address() as { port: number }).port}`;
    cleanup.push(async () => {
      await sessions.shutdown();
      await app.close().catch(() => undefined);
      db.close();
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    });
  });

  afterAll(async () => {
    for (const c of cleanup.reverse()) await c();
  });

  it("die PWA liest session.artifacts nach dem Zugende aus dem Ereignis-Strom", async () => {
    const projekt = join(dir, "projekt");
    await mkdir(projekt, { recursive: true });
    const created = await fetch(`${baseUrl}/api/sessions`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ adapter: "schreiber", project: projekt, prompt: "Erstell mir ein Chart" }),
    });
    expect(created.status).toBe(201);
    const id = ((await created.json()) as { id: string }).id;

    let ereignisse: NormalizedEvent[] = [];
    for (let i = 0; i < 200 && !ereignisse.some((e) => kindOf(e) === "session.artifacts"); i++) {
      const res = await fetch(`${baseUrl}/api/sessions/${id}/events?limit=500`, { headers: { authorization: `Bearer ${token}` } });
      ereignisse = (await res.json()) as NormalizedEvent[];
      if (!ereignisse.some((e) => kindOf(e) === "session.artifacts")) await new Promise((r) => setTimeout(r, 25));
    }
    const artefakt = ereignisse.find((e) => kindOf(e) === "session.artifacts");
    expect(artefakt?.type).toBe("system");
    expect(artefakt?.payload).toMatchObject({ kind: "session.artifacts", omitted: 0, reason: null });
    expect((artefakt?.payload as { artifacts: { path: string; origin: string }[] }).artifacts).toEqual([expect.objectContaining({ path: "output/chart.png", origin: "named" })]);
    const zugende = ereignisse.find((e) => kindOf(e) === "session.turn_end");
    expect(zugende?.seq).toBeLessThan(artefakt!.seq);
  });
});
