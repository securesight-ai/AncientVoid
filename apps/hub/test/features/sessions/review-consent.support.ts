/**
 * EPIC-P117 T117.9 — Gerüst für die Freigabe der Zweitmeinung: ein echter Hub
 * (`createHubApp` + `listen`), eine Quelle mit echtem Journal und die Häfen der
 * Zweitmeinung — Signieren und Hashen aus der Infrastruktur, Diff-Stand und
 * Zielstart als Zähler. Die Antwort der Quelle steuern Marken im Prompt; sie
 * entsteht im echten Hub-Lauf (Journal, nötigenfalls K5-Blob), nichts wird ins
 * Journal geschrieben.
 */
import { randomBytes, randomUUID } from "node:crypto";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { expect } from "vitest";
import type { Adapter, NormalizedEvent, WorkerProcess, WorkerRunner } from "@ancientvoid/contracts";
import { basicFeatures } from "@ancientvoid/contracts";
import { createAdapter as createDummy } from "@ancientvoid/adapter-dummy";
import { AccessFile } from "../../../src/features/access/infrastructure/access-file.ts";
import { createHmacConsent, sha256Hex } from "../../../src/features/sessions/infrastructure/second-opinion-crypto.ts";
import { createSecondOpinionState, foldSecondOpinions } from "../../../src/features/sessions/domain/session-links.ts";
import { createSecondOpinionDirs } from "../../../src/features/sessions/infrastructure/second-opinion-dir.ts";
import type { SecondOpinionDiff, SecondOpinionDiffPort, SecondOpinionOrder, SecondOpinionPorts, SecondOpinionStarter } from "../../../src/features/sessions/application/second-opinion-ports.ts";
import { wireSecondOpinion } from "../../../src/composition/second-opinion.ts";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { createHubApp } from "../../../src/composition/app.ts";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { HubDatabase } from "../../../src/composition/db.ts";
import { wireIdentity } from "../../../src/composition/identity.ts";
import { createSessionManager } from "../../support/session-manager.ts";
import { hubAppDeps } from "../../support/hub-app-deps.ts";

export const FRAGE = "Wie baue ich die Suche in der Übersicht um?";
export const ANTWORT = 'Die Suche steht: "ein Index je Sitzung", gebaut beim ersten Öffnen.';
type InjectResponse = Awaited<ReturnType<FastifyInstance["inject"]>>;

export const PATCH_R1 = "diff --git a/suche.ts b/suche.ts\n@@ -1 +1 @@\n-alte Suche\n+neue Suche (r1)";
export const PATCH_R2 = "diff --git a/suche.ts b/suche.ts\n@@ -1 +1 @@\n-alte Suche\n+neue Suche (r2)";
/** Ablauf der Freigabe in Millisekunden (ADR-0155 §3: 10 Minuten). */
export const FREIGABE_MS = 10 * 60_000;

/** Die Antwort der Quelle — nach den Marken im Prompt. `[geheim:Wert]` nennt ein Passwort in klaren Worten. */
function antwortDerQuelle(prompt: string | undefined): string {
  const text = prompt ?? "";
  const geheim = /\[geheim:([^\]\s]+)\]/.exec(text)?.[1];
  const token = /\[token:([^\]\s]+)\]/.exec(text)?.[1];
  const ende = geheim ? `Das sudo pw ist ${geheim}.` : token ? `Die Antwort nennt ${token} und sonst nichts.` : "Ende des langen Texts.";
  if (text.includes("[lang]")) return `${"x".repeat(4500)}\n${ende}`;
  if (geheim) return `Kurz geprüft. ${ende}`;
  return ANTWORT;
}

/** Ein Worker, der von selbst sauber endet — das Zugende der Quelle kommt über den normalen Hub-Weg. */
const auslaufRunner: WorkerRunner = {
  kind: "test",
  isAvailable: async () => true,
  list: async () => [],
  reapOrphans: async () => [],
  killByName: async () => {},
  async spawn() {
    let exit: ((code: number | null) => void) | undefined;
    const proc: WorkerProcess = { onStdout() {}, onStderr() {}, onExit(cb) { exit = cb; }, write() {}, kill: async () => {}, exited: async () => ({ code: 0 }) };
    setTimeout(() => exit?.(0), 5);
    return proc;
  },
};

const faehigkeiten = (isoliert: boolean) => ({
  reasoning: true, tools: false, cost: false, steer: true, usage: false, nativeDiscovery: "none" as const, nativeResume: "none" as const,
  features: basicFeatures({ followUp: true, interrupt: true, ...(isoliert ? { isolatedReview: true } : {}) }),
});

/** Die Quelle: antwortet sofort aus dem Prompt; `[ziel]` markiert sie als technisches Ziel einer Zweitmeinung, `[kosten]` kostet 1 USD. */
function quellAdapter(): Adapter {
  // `[kosten]`: die Antwort kostet 1 USD — als Zug-Messwert am Ereignis, nicht in seiner Nutzlast.
  const antwort = (text: string | undefined) => ({
    type: "assistant" as const,
    summary: "Antwort der Quelle",
    payload: { text: antwortDerQuelle(text) },
    ...(text?.includes("[kosten]") ? { costUsd: 1 } : {}),
  });
  return {
    id: "quelle",
    version: "0.0.1",
    capabilities: () => faehigkeiten(false),
    async start(spec, ctx) {
      if (spec.prompt?.includes("[ziel]")) {
        ctx.emit({ type: "system", summary: "Ankunft einer Zweitmeinung", payload: { kind: "session.second_opinion_in", requestId: randomUUID(), fromSessionId: "andere-quelle" } });
      }
      ctx.emit(antwort(spec.prompt));
      await ctx.spawnWorker(["quelle-schlaeft-nicht"]);
      return { sessionId: ctx.sessionId };
    },
    async steer(_handle, input, ctx) {
      if (input.kind === "prompt") ctx.emit(antwort(input.text));
      return { ok: true };
    },
    async status() {
      return { state: "healthy" };
    },
    async stop() {},
  };
}

/** Ein Ziel, das die isolierte Zweitmeinung meldet — in dieser Karte startet es nie. */
function zielAdapter(id: string): Adapter {
  return {
    id,
    version: "0.0.1",
    capabilities: () => ({ ...faehigkeiten(true), steer: false }),
    async start() {
      throw new Error(`${id}: das Ziel startet nicht in dieser Karte (T117.11)`);
    },
    async steer() {
      return { ok: false as const, detail: `${id}: das Ziel liest nur — keine Steuerung` };
    },
    async status() {
      return { state: "healthy" };
    },
    async stop() {},
  };
}

export interface ZweitmeinungsHub {
  dir: string;
  app: FastifyInstance;
  store: EventStore;
  access: AccessFile;
  sessions: ReturnType<typeof createSessionManager>;
  tokens: ReturnType<typeof wireIdentity>["tokens"];
  /** Wanduhr der Hub-Laufzeit — der Test stellt sie. */
  now: number;
  /** Was der Zielstart bekam, in Reihenfolge. */
  starts: SecondOpinionOrder[];
  /** Je Start: stand `vorbereitet` schon im Journal der Quelle? */
  journalVorStart: boolean[];
  /** Hält den Zielstart offen, bis das Versprechen einlöst (Gleichzeitigkeit). */
  halten: Promise<void> | null;
  diff: { current: SecondOpinionDiff | { error: string } };
  token(label: string): string;
  post(token: string, url: string, payload: object): Promise<InjectResponse>;
  /** Legt eine Quelle an und wartet auf ihr Zugende; `seq` ist ihre Antwort. */
  quelle(prompt: string, extra?: Record<string, unknown>): Promise<{ id: string; seq: number }>;
  /** Aufträge der Quelle aus ihrem Journal (K7-Faltung). */
  auftraege(id: string): Promise<Array<{ requestId: string; state: string }>>;
  close(): Promise<void>;
}

/** `haefen`: `fake` (Standard) zählt Diff und Zielstart; `composition` ist die echte Verdrahtung (Zielstart laut 501); `keine` lässt die Häfen weg. */
export async function zweitmeinungsHub(optionen: { haefen?: "fake" | "composition" | "keine" } = {}): Promise<ZweitmeinungsHub> {
  const dir = await mkdtemp(join(tmpdir(), "p117-consent-"));
  const db = new HubDatabase(":memory:");
  const store = new EventStore(dir);
  const registry = new AdapterRegistry();
  registry.register("quelle", quellAdapter);
  registry.register("ziel", () => zielAdapter("ziel"));
  registry.register("ziel2", () => zielAdapter("ziel2"));
  registry.register("dummy", createDummy);
  const access = new AccessFile({ path: join(dir, "secrets.env") });
  access.start();
  const tokens = wireIdentity(db).tokens;
  /** Ein Token je Label — ein Widerruf trifft genau das eine Gerät. */
  const geraete = new Map<string, string>();
  const hub: ZweitmeinungsHub = {
    dir, store, access, tokens, app: undefined as unknown as FastifyInstance, sessions: undefined as unknown as ZweitmeinungsHub["sessions"],
    now: Date.now(), starts: [], journalVorStart: [], halten: null, diff: { current: { error: "kein Diff-Stand gesetzt" } },
    token: (label) => {
      const vorhanden = geraete.get(label);
      if (vorhanden) return vorhanden;
      const token = tokens.issue(label).token;
      geraete.set(label, token);
      return token;
    },
    post: (token, url, payload) => hub.app.inject({ method: "POST", url, headers: { authorization: `Bearer ${token}` }, payload }),
    async auftraege(id) {
      return foldSecondOpinions(createSecondOpinionState(), (await store.replay(id)).sort((a, b) => a.seq - b.seq)).requests.map((r) => ({ requestId: r.requestId, state: r.state }));
    },
    async quelle(prompt, extra = {}) {
      const projekt = join(dir, "quellen", randomUUID());
      await mkdir(projekt, { recursive: true });
      const res = await hub.post(hub.token("pixel-9"), "/api/sessions", { adapter: "quelle", project: projekt, workspaceMode: "direct", prompt, ...extra });
      expect(res.statusCode, res.body).toBe(201);
      const { id } = res.json() as { id: string };
      // Das Zugende der Quelle: `idle`, oder `parked` (etwa Budget erschöpft) — nie `working`.
      await expect.poll(() => ["idle", "parked"].includes(hub.sessions.get(id)?.status ?? ""), { timeout: 10_000 }).toBe(true);
      const antwort = (await store.replay(id)).find((e) => e.type === "assistant");
      if (!antwort) throw new Error("die Quelle hat keine Antwort im Journal");
      return { id, seq: antwort.seq };
    },
    async close() {
      await hub.app.close().catch(() => undefined);
      await hub.sessions.shutdown().catch(() => undefined);
      access.stop();
      db.close();
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    },
  };
  const start: SecondOpinionStarter = {
    async start(order) {
      const journal = await store.replay(order.request.sourceSessionId);
      hub.journalVorStart.push(journal.some((e) => e.payload.kind === "session.second_opinion" && e.payload.state === "vorbereitet" && e.payload.requestId === order.request.requestId));
      hub.starts.push(order);
      if (hub.halten) await hub.halten;
    },
  };
  const fakeDiff: SecondOpinionDiffPort = async () => hub.diff.current;
  const haefen: SecondOpinionPorts =
    optionen.haefen === "composition" ? { ...wireSecondOpinion(dir), diff: fakeDiff } : { sha256: sha256Hex, consent: createHmacConsent(randomBytes(32)), diff: fakeDiff, start, dirs: createSecondOpinionDirs(dir, () => undefined) };
  hub.sessions = createSessionManager({
    db, events: store, adapters: registry, workers: auslaufRunner,
    access: { file: access },
    clock: { nowMs: () => hub.now, nowIso: () => new Date(hub.now).toISOString() },
    ...(optionen.haefen === "keine" ? {} : { secondOpinion: haefen }),
  });
  hub.app = await createHubApp(hubAppDeps({
    session: hub.sessions, db, tokens, registry, access, projectRoots: [dir],
    auth: { tokens, enforceTailnetIdentity: false }, store,
  }));
  await hub.app.listen({ port: 0, host: "127.0.0.1" });
  return hub;
}

/** Der Ablauf einer Anfrage: Vorschau, dann Versand mit ihrer Freigabe. */
export async function vorschau(hub: ZweitmeinungsHub, token: string, quelle: string, anfrage: object): Promise<InjectResponse> {
  return hub.post(token, `/api/sessions/${quelle}/second-opinion/preview`, anfrage);
}
export async function versand(hub: ZweitmeinungsHub, token: string, quelle: string, anfrage: object, consent: string): Promise<InjectResponse> {
  return hub.post(token, `/api/sessions/${quelle}/second-opinion`, { ...anfrage, consent });
}

/** Die Ereignisse einer Zweitmeinung im Journal der Quelle. */
export function zweitmeinungsEreignisse(events: readonly NormalizedEvent[]): NormalizedEvent[] {
  return events.filter((e) => e.payload.kind === "session.second_opinion");
}
