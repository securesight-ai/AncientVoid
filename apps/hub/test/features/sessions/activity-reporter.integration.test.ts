import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { ACTIVITY_TOKEN_ENV, REPORTER_TOKEN_PREFIX, basicFeatures, type Adapter } from "@ancientvoid/contracts";
import { ProcessRunner } from "@ancientvoid/workers";
import { createApprovalService } from "../../../src/features/approvals/index.ts";
import { createHubApp } from "../../../src/composition/app.ts";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { HubDatabase } from "../../../src/composition/db.ts";
import { createActivityReporter } from "../../../src/features/identity/application/activity-reporter.ts";
import { TokenService } from "../../../src/features/identity/infrastructure/tokens.ts";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { createSessionManager } from "../../support/session-manager.ts";
import type { SessionsService } from "../../../src/features/sessions/application/sessions-service.ts";
import { hubAppDeps } from "../../support/hub-app-deps.ts";
import { waitFor } from "./activity-register.support.ts";

type Kontext = Parameters<Adapter["start"]>[1];

/** Ein Adapter, dessen Arbeitsprozess den Zugang aus seiner Umgebung in eine Datei schreibt — mehr tut er nicht. */
function melderAdapter(ausgabe: string): Adapter {
  const zug = async (ctx: Kontext) => {
    ctx.turn?.("working");
    const proc = await ctx.spawnWorker([
      process.execPath,
      "-e",
      `require("node:fs").appendFileSync(process.argv[1], (process.env.${ACTIVITY_TOKEN_ENV} ?? "OHNE") + "\\n" + (process.env.ANCIENTVOID_URL ?? "OHNE") + "\\n")`,
      "--",
      `${ausgabe}.${ctx.sessionId}`,
    ]);
    void proc.exited().then(() => ctx.turn?.("idle"));
  };
  return {
    id: "melder",
    version: "0.0.1",
    capabilities: () => ({ reasoning: false, tools: false, cost: false, steer: true, usage: false, nativeDiscovery: "none", nativeResume: "native", features: basicFeatures() }),
    async start(_spec, ctx) {
      await zug(ctx);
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

/** Ein Adapter, der in seiner Arbeitsumgebung das echte hubctl einen kurzen Lauf melden lässt. */
function laeuferAdapter(hub: string): Adapter {
  const klartext = fileURLToPath(new URL("../../../../hubctl/src/cli.ts", import.meta.url));
  return {
    id: "laeufer",
    version: "0.0.1",
    capabilities: () => ({ reasoning: false, tools: false, cost: false, steer: true, usage: false, nativeDiscovery: "none", nativeResume: "native", features: basicFeatures() }),
    async start(_spec, ctx) {
      ctx.turn?.("working");
      // Die kurze Laufzeit ist echt: hubctl meldet Beginn und Ende zum Beispiel nur, solange sein Kind läuft.
      const kind = 'setTimeout(() => process.exit(process.env.ANCIENTVOID_ACTIVITY_TOKEN ? 99 : 0), 800)';
      const proc = await ctx.spawnWorker([process.execPath, klartext, "activity", ctx.sessionId, "probe", "run", "--", process.execPath, "-e", kind], {
        env: { ANCIENTVOID_URL: hub, ANCIENTVOID_TOKEN: "" },
      });
      void proc.exited().then(() => ctx.turn?.("idle"));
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

/**
 * EPIC-P123 T123.8 / ADR-0164 (AC-P123-10): Der Hub reicht jeder Session einen Zugang, der nur Meldungen
 * ihrer eigenen Arbeit trägt — `hubctl activity` funktioniert damit in jeder Session, auch wo omp seine
 * Hintergrundjobs nicht im Strom meldet. Fremde Session, Lesen und jeder andere Weg bleiben zu.
 */
describe("Zugang nur für Meldungen der eigenen Session (ADR-0164)", () => {
  let dir: string;
  let ausgabe: string;
  let db: HubDatabase;
  let app: FastifyInstance;
  let tokens: TokenService;
  let mensch: string;
  let sessions: SessionsService;
  let registry: AdapterRegistry;

  const anfrage = (methode: "GET" | "POST" | "DELETE", url: string, token: string, payload?: unknown) =>
    app.inject({ method: methode, url, headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, ...(payload === undefined ? {} : { payload: payload as object }) });
  const melden = (sessionId: string, token: string) =>
    anfrage("POST", `/api/sessions/${sessionId}/activity`, token, { id: "job:gate", kind: "job", state: "running", label: "gate" });
  const sessionAnlegen = async (adapter = "melder"): Promise<string> => {
    const created = await anfrage("POST", "/api/sessions", mensch, { adapter, project: dir, prompt: "start" });
    expect(created.statusCode, created.body).toBe(201);
    return (created.json() as { id: string }).id;
  };
  /** Der Zugang, den der Arbeitsprozess der Session bekommen hat — aus der Datei, in die er ihn geschrieben hat. */
  const zugangDerSession = async (id: string): Promise<string> => {
    const datei = `${ausgabe}.${id}`;
    await waitFor(async () => (await readFile(datei, "utf8").catch(() => "")).includes("\n"), "der Arbeitsprozess schreibt seinen Zugang");
    return (await readFile(datei, "utf8")).trim().split("\n")[0] as string;
  };

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "av-activity-reporter-"));
    ausgabe = join(dir, "umgebung.txt");
    db = new HubDatabase(":memory:");
    tokens = new TokenService(db);
    mensch = tokens.issue("pixel").token;
    registry = new AdapterRegistry();
    registry.register("melder", () => melderAdapter(ausgabe), {});
    sessions = createSessionManager({
      db,
      events: new EventStore(dir),
      adapters: registry,
      workers: new ProcessRunner(),
      tokens,
      toolPermissions: { approvals: createApprovalService(db), timeoutMs: 1000, activityToken: createActivityReporter(tokens), hubUrl: "http://127.0.0.1:7399" },
    });
    app = await createHubApp(hubAppDeps({ db, session: sessions, tokens, registry, auth: { tokens, enforceTailnetIdentity: false } }));
  });

  afterEach(async () => {
    await sessions.shutdown();
    await app.close().catch(() => undefined);
    db.close();
    await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });

  it("der Arbeitsprozess der Session trägt den Zugang; in der Datenbank steht nur sein Hash", async () => {
    const id = await sessionAnlegen();
    const zugang = await zugangDerSession(id);

    expect(zugang).toMatch(/^avt_/);
    expect(tokens.identify(zugang)?.label).toBe(`${REPORTER_TOKEN_PREFIX}${id}`);
    const zeilen = db.prepare("SELECT token_hash, label, capabilities FROM device_tokens").all();
    expect(JSON.stringify(zeilen)).not.toContain(zugang);
  });

  it("ADR-0174: mit dem Zugang kommt die Adresse des Hubs, der ihn ausgestellt hat", async () => {
    const id = await sessionAnlegen();
    await zugangDerSession(id);
    expect((await readFile(`${ausgabe}.${id}`, "utf8")).trim().split("\n")[1]).toBe("http://127.0.0.1:7399");
  });

  it("melden: die eigene Session ja, eine fremde Session und jeder andere Weg nein", async () => {
    const eigene = await sessionAnlegen();
    const fremde = await sessionAnlegen();
    const zugang = await zugangDerSession(eigene);

    const ok = await melden(eigene, zugang);
    expect(ok.statusCode, ok.body).toBe(200);
    expect((ok.json() as { ok: boolean }).ok).toBe(true);

    const fremd = await melden(fremde, zugang);
    expect(fremd.statusCode).toBe(403);
    expect((fremd.json() as { error: string }).error).toBe("reporter token not allowed here");
    expect(sessions.openActivities(fremde)).toEqual([]);

    for (const [methode, url, payload] of [
      ["GET", `/api/sessions/${eigene}`, undefined],
      ["GET", "/api/sessions", undefined],
      ["GET", `/api/sessions/${eigene}/activity`, undefined],
      ["GET", `/api/sessions/${eigene}/events?afterSeq=0`, undefined],
      ["DELETE", `/api/sessions/${eigene}`, undefined],
      ["POST", "/api/tokens", { label: "agent:pi" }],
    ] as const) {
      const res = await anfrage(methode, url, zugang, payload);
      expect(res.statusCode, `${methode} ${url}: ${res.body}`).toBe(403);
    }
    expect(tokens.list().map((t) => t.label)).not.toContain("agent:pi");
  });

  it("die Meldung steht als Hintergrundarbeit mit Herkunft „Agent“ an der Session", async () => {
    const id = await sessionAnlegen();
    const zugang = await zugangDerSession(id);

    expect((await melden(id, zugang)).statusCode).toBe(200);

    const detail = (await anfrage("GET", `/api/sessions/${id}`, mensch)).json() as { stand: { group: string; source: string }; sideStatus: { stories: { label: string; kind: string; origin: string }[] } };
    expect(detail.stand).toMatchObject({ group: "running", source: "background" });
    expect(detail.sideStatus.stories.find((story) => story.label === "gate")).toMatchObject({ kind: "background", origin: "agent" });
  });

  it("das echte hubctl meldet aus der Arbeitsumgebung: der Lauf steht mit Herkunft „Agent“ und endet mit Ergebnis", async () => {
    await app.listen({ port: 0, host: "127.0.0.1" });
    const port = (app.server.address() as { port: number }).port;
    registry.register("laeufer", () => laeuferAdapter(`http://127.0.0.1:${port}`), {});
    const id = await sessionAnlegen("laeufer");
    type Nebenstand = { stories: { label: string; origin: string }[]; ended: { label: string; kind: string; code: number }[] };
    const nebenstand = async (): Promise<Nebenstand> => ((await anfrage("GET", `/api/sessions/${id}`, mensch)).json() as { sideStatus: Nebenstand }).sideStatus;

    // Die Herkunft steht nur, solange der Lauf läuft: dieselbe Lesung prüfen, in der er auftaucht.
    let amLaufen: Nebenstand["stories"][number] | undefined;
    for (let versuch = 0; amLaufen === undefined && versuch < 250; versuch++) {
      amLaufen = (await nebenstand()).stories.find((story) => story.label === "probe");
      if (amLaufen === undefined) await new Promise((r) => setTimeout(r, 20));
    }
    expect(amLaufen).toMatchObject({ kind: "background", origin: "agent" });
    await waitFor(async () => (await nebenstand()).ended.some((lauf) => lauf.label === "probe"), "hubctl hat das Ende gemeldet");
    expect((await nebenstand()).ended.find((lauf) => lauf.label === "probe")).toMatchObject({ kind: "background", code: 0 });
    expect(tokens.list().filter((t) => t.label.startsWith("reporter:")).map((t) => t.label)).toEqual([`reporter:${id}`]);
  });
  it("Löschen widerruft den Zugang", async () => {
    const id = await sessionAnlegen();
    const zugang = await zugangDerSession(id);
    expect(tokens.verify(zugang)).toBe(true);

    expect((await anfrage("POST", `/api/sessions/${id}/stop`, mensch, {})).statusCode).toBe(200);
    expect((await anfrage("DELETE", `/api/sessions/${id}`, mensch)).statusCode).toBe(204);

    expect(tokens.verify(zugang)).toBe(false);
    expect((await melden(id, zugang)).statusCode).toBe(401);
  });

  it("Archivieren widerruft den Zugang; die andere Session behält ihren", async () => {
    const erste = await sessionAnlegen();
    const zugangErste = await zugangDerSession(erste);
    const zweite = await sessionAnlegen();
    const zugangZweite = await zugangDerSession(zweite);
    expect(zugangZweite).not.toBe(zugangErste);

    expect((await anfrage("POST", `/api/sessions/${erste}/archive`, mensch, { archived: true })).statusCode).toBe(200);

    expect(tokens.verify(zugangErste)).toBe(false);
    expect(tokens.verify(zugangZweite)).toBe(true);
  });
});
