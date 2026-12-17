import { basicFeatures, type Adapter, type AdapterContext, type SessionSpec } from "@ancientvoid/contracts";
import { describe, expect, it, beforeAll, afterAll } from "vitest";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { HubDatabase } from "../../../src/composition/db.ts";
import { ProcessRunner } from "@ancientvoid/workers";
import { createAdapter as createDummy } from "@ancientvoid/adapter-dummy";
import { createSessionManager } from "../../support/session-manager.ts";
import { waitFor } from "./session-manager.support.ts";

describe("SessionManager mirror (ADR-0011 Erweiterung)", () => {
  let dir: string;
  let dataDir: string;
  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "ancientvoid-mirror-sm-"));
    dataDir = join(dir, "opencode-data");
    await mkdir(dataDir, { recursive: true });
    const { DatabaseSync } = await import("node:sqlite");
    const odb = new DatabaseSync(join(dataDir, "opencode.db"));
    odb.exec("CREATE TABLE session (id TEXT PRIMARY KEY, directory TEXT, title TEXT, time_created INTEGER, time_updated INTEGER)");
    odb.exec("CREATE TABLE message (id TEXT PRIMARY KEY, session_id TEXT, time_created INTEGER, time_updated INTEGER, data TEXT)");
    odb.exec("CREATE TABLE part (id TEXT PRIMARY KEY, message_id TEXT, session_id TEXT, time_created INTEGER, time_updated INTEGER, data TEXT)");
    odb.prepare("INSERT INTO session VALUES (?,?,?,?,?)").run("ses_live", dir, "Spiegel-Titel", 1000, 2000);
    odb.prepare("INSERT INTO message VALUES (?,?,?,?,?)").run("m1", "ses_live", 1000, 1000, JSON.stringify({ role: "user" }));
    odb.prepare("INSERT INTO part VALUES (?,?,?,?,?,?)").run("p1", "m1", "ses_live", 1000, 1000, JSON.stringify({ type: "text", text: "erste Frage" }));
    odb.close();
  });
  afterAll(async () => {
    await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });

  function manager() {
    const db = new HubDatabase(":memory:");
    const store = new EventStore(dir);
    const registry = new AdapterRegistry();
    registry.register("dummy", createDummy);
    return { manager: createSessionManager({
                                           db: db,
                                           events: store,
                                           adapters: registry,
                                           workers: new ProcessRunner(),
                                           reportingSinks: [],
                                           observability: {},
                                           mirrorDataDir: dataDir,
                                         }), db };
  }

  it("creates a read-only mirror without any adapter and imports the chat", async () => {
    const { manager: sm, db } = manager();
    try {
      // adapter "opencode" is deliberately NOT registered — a mirror runs nothing
      const record = await sm.create({ adapter: "opencode", project: dir, mirrorNativeSessionId: "ses_live" });
      expect(record.controlMode).toBe("mirror");
      expect(record.status).toBe("idle");
      expect(record.title).toBe("Spiegel-Titel");
      expect(record.nativeSessionId).toBe("ses_live");
      const events = await sm.tail(record.id, 0);
      expect(events.some((e) => e.type === "user" && (e.payload as { text?: string }).text === "erste Frage")).toBe(true);
      // steering anything into the mirror is loudly refused
      const ack = await sm.steer(record.id, { kind: "prompt", text: "hack" });
      expect(ack).toMatchObject({ ok: false });
    } finally {
      await sm.shutdown();
      db.close();
    }
  });

  it("refreshMirror appends only the delta — new opencode parts become events", async () => {
    const { manager: sm, db } = manager();
    try {
      const record = await sm.create({ adapter: "opencode", project: dir, mirrorNativeSessionId: "ses_live" });
      const before = (await sm.tail(record.id, 0)).length;
      const { DatabaseSync } = await import("node:sqlite");
      const odb = new DatabaseSync(join(dataDir, "opencode.db"));
      odb.prepare("INSERT INTO message VALUES (?,?,?,?,?)").run("m2", "ses_live", 3000, 3000, JSON.stringify({ role: "assistant" }));
      odb.prepare("INSERT INTO part VALUES (?,?,?,?,?,?)").run("p2", "m2", "ses_live", 3000, 3000, JSON.stringify({ type: "text", text: "neue Antwort" }));
      odb.close();
      await sm.refreshMirror(record.id);
      const events = await sm.tail(record.id, 0);
      expect(events.length).toBe(before + 2); // the assistant event + the delta marker
      expect(events.some((e) => e.type === "assistant" && (e.payload as { text?: string }).text === "neue Antwort")).toBe(true);
      // idempotent: refreshing again without new parts adds only the marker
      await sm.refreshMirror(record.id);
      const again = await sm.tail(record.id, 0);
      expect(again.length).toBe(events.length + 1);
      expect(again.filter((e) => e.type === "assistant")).toHaveLength(1);
    } finally {
      await sm.shutdown();
      db.close();
    }
  });
});

describe("SessionManager adoption (BUG-0039)", () => {
  let dir: string;
  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "ancientvoid-adopt-"));
  });
  afterAll(async () => {
    await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });

  it("passes importHistory along the native id and ends idle without a prompt", async () => {
    const seen: SessionSpec[] = [];
    const fake: Adapter = {
      id: "fake-acp",
      version: "0.0.1",
      capabilities() {
        return { reasoning: false, tools: false, cost: false, steer: true, usage: false, nativeDiscovery: "none", nativeResume: "none", features: basicFeatures() };
      },
      async start(spec: SessionSpec, ctx: AdapterContext) {
        seen.push(spec);
        // the adoption's history import — what a loadSession-capable agent
        // replays during start()
        ctx.emit({ type: "assistant", summary: "alte Nachricht aus der übernommenen Session", payload: { text: "alte Nachricht aus der übernommenen Session" } });
        return { sessionId: ctx.sessionId };
      },
      async status() {
        return { state: "healthy" };
      },
      async steer() {
        return { ok: false, detail: "fake" };
      },
      async stop() {},
    };
    const db = new HubDatabase(":memory:");
    const store = new EventStore(dir);
    const registry = new AdapterRegistry();
    registry.register("fake-acp", () => fake);
    const manager = createSessionManager({ db: db, events: store, adapters: registry, workers: new ProcessRunner() });
    try {
      const record = await manager.create({ adapter: "fake-acp", project: dir, adoptNativeSessionId: "ses_adopt_1" });
      expect(seen[0]!.args).toMatchObject({ resumeSessionId: "ses_adopt_1", importHistory: true });
      expect(manager.get(record.id)?.status).toBe("idle");
      const events = await manager.tail(record.id, 0);
      expect(events.some((e) => e.type === "assistant")).toBe(true);
    } finally {
      await manager.shutdown();
      db.close();
    }
  });

  it("ADR-0040: Kopie und Titel der Übernahme werden an den Adapter und in den Record gegeben, discover sucht darin", async () => {
    const seen: SessionSpec[] = [];
    const fake: Adapter = {
      id: "fake-claude",
      version: "0.0.1",
      capabilities() {
        return { reasoning: false, tools: false, cost: false, steer: true, usage: false, nativeDiscovery: "none", nativeResume: "none", features: basicFeatures() };
      },
      async start(spec: SessionSpec, ctx: AdapterContext) {
        seen.push(spec);
        return { sessionId: ctx.sessionId };
      },
      async status() {
        return { state: "healthy" };
      },
      async steer() {
        return { ok: true };
      },
      async stop() {},
    };
    const db = new HubDatabase(":memory:");
    const store = new EventStore(dir);
    const registry = new AdapterRegistry();
    registry.register("fake-claude", () => fake);
    const manager = createSessionManager({ db: db, events: store, adapters: registry, workers: new ProcessRunner() });
    try {
      const record = await manager.create({ adapter: "fake-claude", project: dir, adoptNativeSessionId: "n-42", adoptFork: true, title: "Mobile-hub Session-Abbrüche" });
      expect(seen[0]!.args).toMatchObject({ resumeSessionId: "n-42", forkSession: true });
      expect(manager.get(record.id)).toMatchObject({ title: "Mobile-hub Session-Abbrüche", fork: true, nativeSessionId: "n-42" });

      const hit = await manager.discover([], 0, 50, { q: "abbrüche" });
      expect(hit.items.map((i) => i.hubSessionId)).toEqual([record.id]);
      expect(hit.items[0]).toMatchObject({ title: "Mobile-hub Session-Abbrüche", fork: true });
      expect((await manager.discover([], 0, 50, { q: "nichts davon" })).items).toEqual([]);

      const plain = await manager.create({ adapter: "fake-claude", project: dir, adoptNativeSessionId: "n-43" });
      expect(seen[1]!.args).not.toHaveProperty("forkSession");
      expect(manager.get(plain.id)?.fork).toBe(false);
    } finally {
      await manager.shutdown();
      db.close();
    }
  });

  it("ADR-0041: eine externe Zeile aus dem Worktree einer Hub-Session ist keine zweite Session", async () => {
    const fake: Adapter = {
      id: "fake-wt",
      version: "0.0.1",
      capabilities() {
        return { reasoning: false, tools: false, cost: false, steer: true, usage: false, nativeDiscovery: "none", nativeResume: "none", features: basicFeatures() };
      },
      async start(_spec: SessionSpec, ctx: AdapterContext) {
        return { sessionId: ctx.sessionId };
      },
      async status() {
        return { state: "healthy" };
      },
      async steer() {
        return { ok: true };
      },
      async stop() {},
    };
    const db = new HubDatabase(":memory:");
    const registry = new AdapterRegistry();
    registry.register("fake-wt", () => fake);
    const manager = createSessionManager({
                                         db: db,
                                         events: new EventStore(dir),
                                         adapters: registry,
                                         workers: new ProcessRunner(),
                                       });
    try {
      const own = await manager.create({ adapter: "fake-wt", project: dir });
      const row = (project: string, native: string) =>
        ({ hubSessionId: null, project, adapter: "pi", status: "observed", controlMode: "observed", harness: "cli", hostId: "local", nativeSessionId: native, resumeVersion: 1, observedAt: "2026-10-28T10:00:00.000Z", unsupportedResume: false, fork: false, parentSessionId: null }) as const;
      const source = { id: "t", list: async () => [row(`${dir}/data/worktrees/${own.id}`, "a"), row(`${dir}/data/worktrees/${"0".repeat(8)}-0000-0000-0000-${"0".repeat(12)}`, "b"), row("/work/app", "c")] };
      const { items } = await manager.discover([source], 0, 50);
      expect(items.filter((i) => i.hubSessionId === null).map((i) => i.nativeSessionId).sort()).toEqual(["b", "c"]);
    } finally {
      await manager.shutdown();
      db.close();
    }
  });

  // BUG-0188 (live belegt 2026-11-17, Hermes-Session d2910969): stop()
  // abortet das Signal, bevor der Adapter den onExit-Flush der Worker-Ausgabe
  // liefert — das hermes.native_session-Event mit payload.nativeSessionId
  // (der generische Binding-Griff, s. emitEvents) wurde still verworfen.
  // 76 Messages echte Arbeit waren danach über den Hub unerreichbar (K7).
  it("BUG-0188: Adapter-Event mit nativeSessionId nach stop() überlebt — Binding und EventStore", async () => {
    const lateDir = await mkdtemp(join(tmpdir(), "ancientvoid-sm-latebind-"));
    let lateCtx: AdapterContext | undefined;
    const oneShot: Adapter = {
      id: "oneshot",
      version: "0.0.1",
      capabilities() {
        return {
          reasoning: false,
          tools: false,
          cost: false,
          steer: true,
          usage: false,
          nativeDiscovery: "none",
          nativeResume: "native",
          resume: { argv: ["oneshot", "--resume", "{sessionId}"], ref: "native", hub: true, auto: true },
          features: basicFeatures(),
        };
      },
      async start(_spec: SessionSpec, ctx: AdapterContext) {
        lateCtx = ctx;
        return { sessionId: ctx.sessionId };
      },
      async status() {
        return { state: "healthy" };
      },
      async steer() {
        return { ok: true };
      },
      async stop() {
        // Form des hermes-onExit-Flush nach dem Kill: das Binding kommt
        // NACH dem Abort — hier modelliert als sofortiger Folge-Callback.
        setImmediate(() =>
          lateCtx?.emit({ type: "system", summary: "Hermes · Session SID-1", payload: { kind: "hermes.native_session", nativeSessionId: "SID-1" } }),
        );
      },
    };
    const db = new HubDatabase(":memory:");
    const registry = new AdapterRegistry();
    registry.register("oneshot", () => oneShot);
    const store = new EventStore(lateDir);
    const manager = createSessionManager({ db: db, events: store, adapters: registry, workers: new ProcessRunner() });
    try {
      const record = await manager.create({ adapter: "oneshot", project: lateDir, prompt: "x" });
      await manager.stop(record.id);
      await waitFor(async () => (manager.get(record.id)?.nativeSessionId ?? null) === "SID-1");
      // Event NACH dem Abort journalisiert; Status bleibt „stopped“
      const events = await store.replay(record.id);
      const late = events.find((e) => (e.payload as { kind?: string }).kind === "hermes.native_session");
      expect(late).toBeDefined();
      expect((late!.payload as { nativeSessionId?: string }).nativeSessionId).toBe("SID-1");
      expect(events.some((e) => (e.payload as { kind?: string }).kind === "session.stopped")).toBe(true);
      expect(manager.get(record.id)?.status).toBe("stopped");
    } finally {
      await manager.shutdown();
      db.close();
      await rm(lateDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });
});
