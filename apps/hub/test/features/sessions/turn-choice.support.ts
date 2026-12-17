/**
 * EPIC-P117 T117.4 — Helfer der Einmalwahl-Tests: der Dummy aus T117.3 (`turnModel: true`) hinter
 * Zählern. Eine „Zustellung“ ist ein Prompt, der den Adapter erreicht — als Neu-Start mit Prompt
 * (der Wieder-Öffnen-Weg) oder als Steer an den lebenden Prozess.
 */
import { expect } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { SessionSpec, SteerInput } from "@ancientvoid/contracts";
import { ProcessRunner } from "@ancientvoid/workers";
import { createAdapter as createDummy } from "@ancientvoid/adapter-dummy";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { HubDatabase } from "../../../src/composition/db.ts";
import { createHubApp } from "../../../src/composition/app.ts";
import { wireIdentity } from "../../../src/composition/identity.ts";
import { createApprovalService } from "../../../src/features/approvals/index.ts";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { createSessionQueue } from "../../../src/features/sessions/infrastructure/sqlite-session-queue.ts";
import type { InferenzPforte } from "../../../src/features/sessions/application/ports.ts";
import type { SessionQueue } from "../../../src/features/sessions/domain/session-queue.ts";
import type { SessionsService as SessionManager } from "../../../src/features/sessions/application/sessions-service.ts";
import { createSessionManager } from "../../support/session-manager.ts";
import { hubAppDeps } from "../../support/hub-app-deps.ts";

/** 100 Ereignisse/s, ein Ereignis je Zug: ein Zug endet zügig. `hubResume` macht die native ID sichtbar. */
const TURN_MODEL_CONFIG = { turnModel: true, eventsPerSecond: 100, autoStopAfterEvents: 1, hubResume: true } as const;

interface CountingOptions {
  /** Ergänzt die Dummy-Konfiguration (sonst `TURN_MODEL_CONFIG`). */
  config?: Record<string, unknown>;
  /** Ein Modellkatalog, den der Adapter meldet — ohne Angabe: keiner (wie der Dummy). */
  catalog?: string[] | "unlesbar";
  midTurnInput?: boolean;
  /** `stop` wirft — der Stopp-Weg scheitert (ADR-0155 §2: Zeile `failed`, nichts wird gesendet). */
  failStop?: boolean;
}

interface CountingDummy {
  registry: AdapterRegistry;
  /** Neu-Starts mit Prompt — der Weg, auf dem ein wieder geöffneter Zug zustellt. */
  starts: SessionSpec[];
  /** Prompts an den lebenden Prozess. */
  steers: SteerInput[];
  deliveries(): number;
  /** Aufrufe von `adapter.stop` — der normale Stopp-Weg des Hubs. */
  stopCount(): number;
  allowStop(): void;
  /** Hält den Einmal-Zug (Start mit `args.oneTurn`) — Versand ohne Ack. */
  holdOneTurn(): void;
  release(): void;
  /** Hält den Stopp vor dem Adapter-Aufruf — die Session steht auf `stopping`. */
  holdStop(): void;
  releaseStop(): void;
}

function deferred(): { promise: Promise<void>; release: () => void } {
  let release = () => undefined as void;
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, release };
}

function countingDummy(options: CountingOptions = {}): CountingDummy {
  const starts: SessionSpec[] = [];
  const steers: SteerInput[] = [];
  let stops = 0;
  let failStop = options.failStop === true;
  let heldTurn: Promise<void> | null = null;
  let heldStop: Promise<void> | null = null;
  const turnGate = deferred();
  const stopGate = deferred();
  const catalog = Array.isArray(options.catalog) ? options.catalog : null;
  const registry = new AdapterRegistry();
  registry.register(
    "dummy",
    (config) => {
      const inner = createDummy(config);
      return {
        ...inner,
        ...(options.midTurnInput ? { capabilities: () => ({ ...inner.capabilities(), midTurnInput: true }) } : {}),
        ...(options.catalog === "unlesbar"
          ? { models: async () => { throw new Error("Katalog nicht erreichbar (Testfall zu ADR-0155)"); } }
          : catalog
            ? { models: async () => catalog.map((id) => ({ id })) }
            : {}),
        start: async (spec, ctx) => {
          if (spec.prompt !== undefined) {
            starts.push(spec);
            if (spec.args?.oneTurn === true && heldTurn) await heldTurn;
          }
          return inner.start(spec, ctx);
        },
        steer: async (handle, input, ctx) => {
          if (input.kind === "prompt") steers.push(input);
          return inner.steer(handle, input, ctx);
        },
        stop: async (handle, ctx) => {
          stops++;
          if (failStop) throw new Error("Stopp fehlgeschlagen (Testfall zu ADR-0155)");
          if (heldStop) await heldStop;
          return inner.stop(handle, ctx);
        },
      };
    },
    { ...TURN_MODEL_CONFIG, ...options.config },
  );
  return {
    registry,
    starts,
    steers,
    deliveries: () => starts.length + steers.length,
    stopCount: () => stops,
    allowStop: () => {
      failStop = false;
    },
    holdOneTurn: () => {
      heldTurn = turnGate.promise;
    },
    release: () => turnGate.release(),
    holdStop: () => {
      heldStop = stopGate.promise;
    },
    releaseStop: () => stopGate.release(),
  };
}

export interface FixtureOptions extends CountingOptions {
  /** Bestehende Session wieder verwenden (Neustart an derselben Ablage) — sonst wird eine angelegt. */
  record?: { id: string };
  /** Mit `eventsDir` gehört der Ordner dem Aufrufer (Absturz und Neustart an derselben Ablage). */
  eventsDir?: string;
  dbFile?: string;
  steerWaitMs?: number;
  autoResumeInterrupted?: boolean;
  pforte?: InferenzPforte;
}

export interface Fixture {
  manager: SessionManager;
  db: HubDatabase;
  adapter: CountingDummy;
  /** Die Warteschlange der Session — direkt beschreibbar, um einen Stand vor dem Steuern einzunehmen. */
  queue: SessionQueue;
  id: string;
  dir: string;
  /** Der Hub stirbt: nichts wird beendet, nur die Ablage bleibt. */
  crash(): Promise<void>;
  close(): Promise<void>;
}

export async function turnChoiceFixture(options: FixtureOptions = {}): Promise<Fixture> {
  const dir = options.eventsDir ?? (await mkdtemp(join(tmpdir(), "ancientvoid-turnchoice-")));
  const db = new HubDatabase(options.dbFile ?? ":memory:");
  const adapter = countingDummy(options);
  const queue = createSessionQueue(db);
  const observability = {
    ...(options.steerWaitMs !== undefined ? { steerWaitMs: options.steerWaitMs } : {}),
    ...(options.autoResumeInterrupted !== undefined ? { autoResumeInterrupted: options.autoResumeInterrupted } : {}),
  };
  const manager = createSessionManager({
    db,
    events: new EventStore(dir),
    adapters: adapter.registry,
    workers: new ProcessRunner(),
    queue,
    ...(options.pforte ? { pforte: options.pforte } : {}),
    ...(Object.keys(observability).length > 0 ? { observability } : {}),
  });
  const record = options.record ?? (await manager.create({ adapter: "dummy", project: dir, prompt: "Erster Zug mit der dauerhaften Wahl" }));
  return {
    manager,
    db,
    adapter,
    queue,
    id: record.id,
    dir,
    crash: async () => {
      await manager.shutdown({ keepWorkers: true });
      db.close();
    },
    close: async () => {
      await manager.shutdown().catch(() => undefined);
      db.close();
      if (!options.eventsDir) await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
    },
  };
}

/** Zeile der Auftrags-ID, wie sie ein Neustart vorfindet. */
export function inputRow(db: HubDatabase, sessionId: string, inputId: string): { content_hash: string | null; state: string } | undefined {
  return db.prepare("SELECT content_hash, state FROM session_inputs WHERE session_id = ? AND input_id = ?").get(sessionId, inputId) as
    | { content_hash: string | null; state: string }
    | undefined;
}

/** Die Payloads einer Ereignisart aus dem Journal der Session. */
export async function eventsOf(manager: SessionManager, sessionId: string, kind: string): Promise<Record<string, unknown>[]> {
  return (await manager.tail(sessionId, 0)).filter((e) => e.payload.kind === kind).map((e) => e.payload);
}

/** Eine Pforte, deren Endpunkt immer belegt ist — ohne echten Motor. */
export function belegtePforte(): InferenzPforte {
  return {
    durchlassen: (_antrag, fn) => fn(),
    frei: () => false,
    reservieren: () => false,
    freigeben: () => undefined,
    schluessel: () => "belegt",
    setzeWeckruf: () => undefined,
  };
}

/** Wartet auf einen Zustand — kein fester Schlaf als einziger Takt (write-tests). */
export async function waitFor(check: () => boolean | Promise<boolean>, ms = 4000): Promise<void> {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    if (await check()) return;
    await new Promise((r) => setTimeout(r, 15));
  }
  throw new Error("waitFor: Bedingung nicht erfüllt");
}

interface Injected {
  statusCode: number;
  json(): unknown;
}

type Call = (method: "GET" | "POST", url: string, payload?: Record<string, unknown>, token?: string) => Promise<Injected>;

export interface HttpFixture {
  sessions: SessionManager;
  adapter: CountingDummy;
  call: Call;
  tokens: ReturnType<typeof wireIdentity>["tokens"];
  /** Ein Agenten-Token (Policy `sessions.prompt`: approve — der Freigabe-Pfad). */
  agentToken(): string;
  close(): Promise<void>;
  /** Eine ruhige Session über die echte Route. */
  idleSession(): Promise<string>;
  /** Nutzlasten des Journals über die echte Route. */
  events(sessionId: string): Promise<Record<string, unknown>[]>;
}

/** Echter Hub (`createHubApp`) mit dem zählenden Dummy; `approvals` schaltet Freigabe-Warteschlange und Schritt-Freigabe ein. */
export async function httpFixture(options: { approvals?: boolean; catalog?: string[] } = {}): Promise<HttpFixture> {
  const dir = await mkdtemp(join(tmpdir(), "ancientvoid-turnchoice-http-"));
  const db = new HubDatabase(":memory:");
  const adapter = countingDummy(options);
  const approvals = options.approvals ? createApprovalService(db, 60_000) : undefined;
  const sessions = createSessionManager({
    db,
    events: new EventStore(dir),
    adapters: adapter.registry,
    workers: new ProcessRunner(),
    ...(approvals ? { approvals } : {}),
  });
  const tokens = wireIdentity(db).tokens;
  const app = await createHubApp(
    hubAppDeps({
      session: sessions,
      db,
      tokens,
      registry: adapter.registry,
      auth: { tokens, enforceTailnetIdentity: false },
      ...(approvals ? { approvals } : {}),
    }),
  );
  const phone = tokens.issue("phone").token;
  const call: Call = (method, url, payload, token = phone) =>
    app.inject({ method, url, headers: { authorization: `Bearer ${token}` }, ...(payload !== undefined ? { payload } : {}) });
  return {
    sessions,
    adapter,
    call,
    tokens,
    agentToken: () => tokens.issue("agent:bot").token,
    idleSession: async () => {
      const created = await call("POST", "/api/sessions", { adapter: "dummy", project: dir, prompt: "Erster Zug" });
      expect(created.statusCode).toBe(201);
      const id = (created.json() as { id: string }).id;
      await waitFor(() => sessions.get(id)?.status === "idle");
      return id;
    },
    events: async (sessionId) =>
      ((await call("GET", `/api/sessions/${sessionId}/events`)).json() as { payload: Record<string, unknown> }[]).map((e) => e.payload),
    close: async () => {
      await app.close().catch(() => undefined);
      await sessions.shutdown().catch(() => undefined);
      db.close();
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
    },
  };
}
