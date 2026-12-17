/**
 * EPIC-P117 T117.11 — Gerüst für den Lebenszyklus der Zweitmeinung (ADR-0155 §3 „Lebenszyklus"): ein
 * echter Hub mit Datei-DB (der Neustart steht auf derselben Ablage auf), eine Quelle, die Prompts weiter
 * annimmt, und Ziele mit steuerbarem Ende. Die Uhr und die Zeitgeber des Timeouts stellt der Test.
 *
 * `starter`: `leben` (Standard) lässt den Hub das Ziel selbst starten und begleiten; die `fake-*`-Arten
 * journalisieren Zustände, wie sie ein Absturz hinterlässt (nichts, Ziel ohne `gestartet`, `gestartet`
 * ohne Beobachtung), damit der Wiederanlauf sie vorfindet.
 */
import { randomBytes, randomUUID } from "node:crypto";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { expect } from "vitest";
import { basicFeatures, type Adapter, type AdapterContext, type NormalizedEvent, type SessionRecord, type SteerInput, type WorkerProcess, type WorkerRunner } from "@ancientvoid/contracts";
import { createSecondOpinionState, foldSecondOpinions, type SecondOpinionLink } from "../../../src/features/sessions/domain/session-links.ts";
import { AccessFile } from "../../../src/features/access/infrastructure/access-file.ts";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { createHmacConsent, sha256Hex } from "../../../src/features/sessions/infrastructure/second-opinion-crypto.ts";
import { createSecondOpinionDirs } from "../../../src/features/sessions/infrastructure/second-opinion-dir.ts";
import type { SecondOpinionDiff, SecondOpinionDiffPort, SecondOpinionPorts, SecondOpinionStarter } from "../../../src/features/sessions/application/second-opinion-ports.ts";
import type { SecondOpinionTimers } from "../../../src/features/sessions/application/second-opinion-life.ts";
import type { SessionsService } from "../../../src/features/sessions/application/sessions-service.ts";
import { createHubApp } from "../../../src/composition/app.ts";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { HubDatabase } from "../../../src/composition/db.ts";
import { wireIdentity } from "../../../src/composition/identity.ts";
import { createSessionManager } from "../../support/session-manager.ts";
import { hubAppDeps } from "../../support/hub-app-deps.ts";

type InjectResponse = Awaited<ReturnType<FastifyInstance["inject"]>>;

export const FRAGE = "Wie baue ich die Suche in der Übersicht um?";
export const ANTWORT = 'Die Suche steht: "ein Index je Sitzung", gebaut beim ersten Öffnen.';
export const ZIELANTWORT = "Zweitmeinung: Die Antwort der Quelle stimmt, ein Index je Sitzung genügt.";
/** Ablauf der Freigabe und der Timeout in Millisekunden (ADR-0155 §3: 10 Minuten). */
export const ZEHN_MINUTEN = 10 * 60_000;

export type StarterArt = "leben" | "fake-nichts" | "fake-ohne-journal" | "fake-gestartet";
type ZielArt = "offen" | "stumm" | "verneint" | "fehler";

/** Was der Test am Ziel steuert: das Ende des offengehaltenen Zugs. */
export interface ZielSteuerung {
  /** Das Ziel liefert sein Ergebnis — der Zug endet sauber (`ohneEnde`: nur das Ereignis, etwa nach einem Stopp). */
  accept(text?: string, optionen?: { ohneEnde?: boolean }): void;
  /** Der Zug endet mit einem Fehlerereignis. */
  weigern(text: string): void;
}

interface Zaehler {
  starts: string[];
  steers: Array<{ adapter: string; kind: SteerInput["kind"] }>;
  stops: string[];
}

export interface Anfrage {
  requestId: string;
  kind: "message";
  subject: { seq: number };
  adapter: string;
  model: string | null;
  blind: boolean;
}

export interface LebensHub {
  dir: string;
  store: EventStore;
  sessions: SessionsService;
  app: FastifyInstance;
  /** Wanduhr der Hub-Laufzeit — der Test stellt sie. */
  now: number;
  aufrufe: Zaehler;
  steuerung: Map<string, ZielSteuerung>;
  /** Seq der Antwort einer Quelle — der Bezug des Auftrags. */
  antwort: Map<string, number>;
  /** Wie dieser Lauf das Ziel startet — vor einem Neustart umstellbar. */
  starter: StarterArt;
  /** Hält das Anlegen des Ziel-Verzeichnisses auf, bis das Versprechen einlöst (Start-Rennen). */
  halten: Promise<void> | null;
  token(label: string): string;
  post(token: string, url: string, payload: object): Promise<InjectResponse>;
  get(token: string | null, url: string): Promise<InjectResponse>;
  /** Legt eine Quelle an und wartet auf ihr Zugende. */
  quelle(): Promise<SessionRecord>;
  anfrage(quelle: SessionRecord, adapter?: string): Anfrage;
  /** Vorschau, dann Versand mit ihrer Freigabe — die Antwort des Versands. */
  senden(token: string, quelleId: string, anfrage: Anfrage): Promise<InjectResponse>;
  abbrechen(token: string, quelleId: string, requestId: string): Promise<InjectResponse>;
  /** Die Aufträge der Quelle aus ihrem Journal (K7-Faltung). */
  auftraege(id: string): Promise<readonly SecondOpinionLink[]>;
  ereignisse(id: string): Promise<NormalizedEvent[]>;
  /** Löscht die ausstehenden Zeitgeber aus (die Uhr stellt der Test vorher). */
  feuertTimers(): void;
  /** Der Hub stirbt (nichts wird beendet) und steht auf derselben Ablage wieder auf — mitsamt Wiederanlauf. */
  neuGestartet(): Promise<void>;
  close(): Promise<void>;
}

/** Die Quelle: antwortet aus dem Prompt, nimmt jeden weiteren Prompt an. */
function quellAdapter(zaehler: Zaehler): Adapter {
  const antwort = (ctx: AdapterContext, text: string | undefined) =>
    ctx.emit({ type: "assistant", summary: "Antwort der Quelle", payload: { text: text?.includes("[lang]") ? `${"x".repeat(4500)}\n${ANTWORT}` : ANTWORT } });
  return {
    id: "quelle",
    version: "0.0.1",
    capabilities: () => ({
      reasoning: true, tools: false, cost: false, steer: true, usage: false, nativeDiscovery: "none", nativeResume: "none",
      features: basicFeatures({ followUp: true, interrupt: true }),
    }),
    async start(spec, ctx) {
      antwort(ctx, spec.prompt);
      await ctx.spawnWorker(["quelle-schlaeft-nicht"]);
      return { sessionId: ctx.sessionId };
    },
    async steer(_handle, input, ctx) {
      zaehler.steers.push({ adapter: "quelle", kind: input.kind });
      if (input.kind === "prompt") antwort(ctx, input.text);
      return { ok: true };
    },
    async status() {
      return { state: "healthy" };
    },
    async stop() {},
  };
}

/** Ein Ziel: bestätigt die Form (oder nicht — `stumm` meldet nichts, `verneint` verneint), hält seinen Zug offen. */
function zielAdapter(id: string, art: ZielArt, zaehler: Zaehler, steuerung: Map<string, ZielSteuerung>): Adapter {
  return {
    id,
    version: "0.0.1",
    capabilities: () => ({
      reasoning: true, tools: false, cost: false, steer: false, usage: false, nativeDiscovery: "none", nativeResume: "none",
      features: basicFeatures({ followUp: false, interrupt: false, isolatedReview: true }),
    }),
    async start(spec, ctx) {
      zaehler.starts.push(id);
      if (art === "fehler") throw new Error(`${id}: Start verweigert (Testfall)`);
      const requestId = (spec.args?.secondOpinion as { requestId?: unknown } | undefined)?.requestId;
      if (art !== "stumm") {
        ctx.emit({
          type: "system",
          summary: `${id}: Isolation ${art === "offen" ? "bestätigt" : "verneint"}`,
          payload: { kind: `${id}.isolated_review`, requestId, confirmed: art === "offen", ...(art === "verneint" ? { reason: "tools_present" } : {}) },
        });
      }
      steuerung.set(id, {
        accept: (text = ZIELANTWORT, optionen) => {
          ctx.emit({ type: "assistant", summary: `${id}: Antwort`, payload: { text } });
          if (!optionen?.ohneEnde) ctx.turn?.("idle");
        },
        weigern: (text) => {
          ctx.emit({ type: "error", summary: `${id}: Fehler im Zug`, payload: { message: text } });
          ctx.turn?.("idle");
        },
      });
      if (art === "stumm") setTimeout(() => steuerung.get(id)?.accept(), 5);
      return { sessionId: ctx.sessionId };
    },
    async steer(_handle, input) {
      zaehler.steers.push({ adapter: id, kind: input.kind });
      return { ok: false, detail: `${id}: nur ein Auftrag` };
    },
    async status() {
      return { state: "healthy" };
    },
    async stop() {
      zaehler.stops.push(id);
    },
  };
}

/** Ein Worker, der von selbst sauber endet — das Zugende der Quelle kommt über den normalen Hub-Weg. */
const auslauf = (): WorkerProcess => {
  let exit: ((code: number | null) => void) | undefined;
  const proc: WorkerProcess = { onStdout() {}, onStderr() {}, onExit(cb) { exit = cb; }, write() {}, kill: async () => {}, exited: async () => ({ code: 0 }) };
  setTimeout(() => exit?.(0), 5);
  return proc;
};

const fakeDiff: SecondOpinionDiffPort = async (): Promise<SecondOpinionDiff | { error: string }> => ({ error: "kein Diff-Stand in dieser Karte" });

export async function lebensHub(optionen: { starter?: StarterArt; timeoutMs?: number } = {}): Promise<LebensHub> {
  const dir = await mkdtemp(join(tmpdir(), "p117-leben-"));
  const aufrufe: Zaehler = { starts: [], steers: [], stops: [] };
  const steuerung = new Map<string, ZielSteuerung>();
  const registry = new AdapterRegistry();
  registry.register("quelle", () => quellAdapter(aufrufe));
  registry.register("ziel", () => zielAdapter("ziel", "offen", aufrufe, steuerung));
  registry.register("ziel-stumm", () => zielAdapter("ziel-stumm", "stumm", aufrufe, steuerung));
  registry.register("ziel-verneint", () => zielAdapter("ziel-verneint", "verneint", aufrufe, steuerung));
  registry.register("ziel-fehler", () => zielAdapter("ziel-fehler", "fehler", aufrufe, steuerung));
  const runner: WorkerRunner = { kind: "test", isAvailable: async () => true, list: async () => [], reapOrphans: async () => [], killByName: async () => {}, spawn: async () => auslauf() };
  const zugangsdatei = join(dir, "secrets.env");
  const access = new AccessFile({ path: zugangsdatei });
  access.start();
  const timers = new Map<number, () => void>();
  let timerNr = 0;
  const zeitgeber: SecondOpinionTimers = {
    set: (_ms, fn) => {
      timers.set(++timerNr, fn);
      return timerNr;
    },
    clear: (handle) => {
      timers.delete(handle as number);
    },
  };

  let db = new HubDatabase(join(dir, "hub.db"));
  const hub: LebensHub = {
    dir, aufrufe, steuerung, antwort: new Map(), starter: optionen.starter ?? "leben", halten: null, now: Date.now(),
    store: undefined as unknown as EventStore,
    sessions: undefined as unknown as SessionsService,
    app: undefined as unknown as FastifyInstance,
    token: () => {
      throw new Error("noch nicht gestartet");
    },
    post: () => {
      throw new Error("noch nicht gestartet");
    },
    get: () => {
      throw new Error("noch nicht gestartet");
    },
    async quelle() {
      // Ein Ordner je Quelle: eine zweite Session im selben Ordner ohne Git braucht die ausdrückliche Bestätigung.
      const projekt = join(dir, "quellen", randomUUID());
      await mkdir(projekt, { recursive: true });
      const record = await hub.sessions.create({ adapter: "quelle", project: projekt, workspaceMode: "direct", prompt: FRAGE }, "pixel-9");
      await expect.poll(() => ["idle", "parked"].includes(hub.sessions.get(record.id)?.status ?? ""), { timeout: 10_000 }).toBe(true);
      const antwort = (await hub.ereignisse(record.id)).find((event) => event.type === "assistant");
      if (!antwort) throw new Error("die Quelle hat keine Antwort im Journal");
      hub.antwort.set(record.id, antwort.seq);
      return hub.sessions.get(record.id)!;
    },
    anfrage: (quelle, adapter = "ziel") => ({ requestId: randomUUID(), kind: "message", subject: { seq: hub.antwort.get(quelle.id)! }, adapter, model: null, blind: false }),
    async senden(token, quelleId, anfrage) {
      const v = await hub.post(token, `/api/sessions/${quelleId}/second-opinion/preview`, anfrage);
      if (v.statusCode !== 200) return v;
      return hub.post(token, `/api/sessions/${quelleId}/second-opinion`, { ...anfrage, consent: v.json().consent as string });
    },
    abbrechen: (token, quelleId, requestId) => hub.post(token, `/api/sessions/${quelleId}/second-opinion/${requestId}/abort`, {}),
    auftraege: async (id) => foldSecondOpinions(createSecondOpinionState(), await hub.ereignisse(id)).requests,
    ereignisse: (id) => hub.store.replay(id).then((events) => events.sort((a, b) => a.seq - b.seq)),
    feuertTimers() {
      for (const fn of [...timers.values()]) fn();
    },
    async neuGestartet() {
      await hub.app.close().catch(() => undefined);
      await hub.sessions.shutdown({ keepWorkers: true });
      db = new HubDatabase(join(dir, "hub.db"));
      await starten();
      await hub.sessions.recoverAll();
    },
    async close() {
      await hub.app.close().catch(() => undefined);
      await hub.sessions.shutdown().catch(() => undefined);
      access.stop();
      db.close();
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    },
  };

  /** Ein Starter, der Zustände hinterlässt, wie sie ein Absturz erzeugt — ohne die Beobachtung des Lebenszyklus. */
  const fakeStarter = (): SecondOpinionStarter => ({
    async start(order) {
      const quelle = hub.sessions.get(order.request.sourceSessionId);
      if (!quelle || hub.starter === "fake-nichts") return;
      const ziel = await hub.sessions.startIsolatedTarget(quelle, order.request, order.prompt, order.request.actor);
      if (!ziel.ok || hub.starter === "fake-ohne-journal") return;
      const live = hub.sessions.openStopped(quelle.id);
      if (live) await hub.sessions.emitSystem(live, "session.second_opinion", { requestId: order.request.requestId, state: "gestartet", targetSessionId: ziel.session.id });
    },
  });

  /** Ein Hub-Lauf auf der aktuellen Datenbank: Manager, App, Häfen. */
  async function starten(): Promise<void> {
    const store = new EventStore(dir);
    hub.store = store;
    const dirs = createSecondOpinionDirs(dir, () => undefined);
    const haefen: SecondOpinionPorts = {
      sha256: sha256Hex,
      consent: createHmacConsent(randomBytes(32)),
      diff: fakeDiff,
      dirs: {
        make: async (requestId) => {
          if (hub.halten) await hub.halten;
          return dirs.make(requestId);
        },
        remove: (path) => dirs.remove(path),
        istZiel: (path) => dirs.istZiel(path),
      },
      ...(hub.starter === "leben" ? {} : { start: fakeStarter() }),
    };
    hub.sessions = createSessionManager({
      db, events: store, adapters: registry, workers: runner,
      access: { file: access, command: "hubctl" },
      clock: { nowMs: () => hub.now, nowIso: () => new Date(hub.now).toISOString() },
      secondOpinion: haefen, secondOpinionTimers: zeitgeber, observability: { secondOpinionTimeoutMs: optionen.timeoutMs ?? ZEHN_MINUTEN },
    });
    const tokens = wireIdentity(db).tokens;
    const geraete = new Map<string, string>();
    hub.token = (label) => {
      const vorhanden = geraete.get(label);
      if (vorhanden) return vorhanden;
      const token = tokens.issue(label).token;
      geraete.set(label, token);
      return token;
    };
    hub.app = await createHubApp(hubAppDeps({
      session: hub.sessions, db, tokens, registry, access, projectRoots: [dir],
      auth: { tokens, enforceTailnetIdentity: false }, store,
    }));
    await hub.app.listen({ port: 0, host: "127.0.0.1" });
    hub.post = (token, url, payload) => hub.app.inject({ method: "POST", url, headers: { authorization: `Bearer ${token}` }, payload });
    hub.get = (token, url) => hub.app.inject({ method: "GET", url, headers: token === null ? {} : { authorization: `Bearer ${token}` } });
  }
  await starten();
  return hub;
}

/** Wartet, bis die Aufträge der Quelle die Bedingung erfüllen. */
export async function erwarteAuftraege(hub: LebensHub, quelleId: string, bedingung: (links: readonly SecondOpinionLink[]) => boolean): Promise<readonly [SecondOpinionLink, ...SecondOpinionLink[]]> {
  await expect.poll(async () => bedingung(await hub.auftraege(quelleId)), { timeout: 10_000 }).toBe(true);
  const [erste, ...rest] = await hub.auftraege(quelleId);
  return [erste!, ...rest];
}

/** Wartet, bis das Journal der Session ein solches Ereignis trägt. */
export async function erwarteEreignis(hub: LebensHub, sessionId: string, art: string): Promise<NormalizedEvent> {
  await expect.poll(async () => (await hub.ereignisse(sessionId)).some((event) => event.payload.kind === art), { timeout: 10_000 }).toBe(true);
  return (await hub.ereignisse(sessionId)).findLast((event) => event.payload.kind === art)!;
}
