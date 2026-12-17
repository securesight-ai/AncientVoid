import { basicFeatures, type Adapter, type AdapterContext, type SessionSpec } from "@ancientvoid/contracts";
import { describe, expect, it, beforeAll, afterAll } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { HubDatabase } from "../../../src/composition/db.ts";
import { ProcessRunner } from "@ancientvoid/workers";
import { createAdapter as createDummy } from "@ancientvoid/adapter-dummy";
import { createSessionManager } from "../../../../../apps/hub/test/support/session-manager.ts";
import { makeManager, waitFor } from "./session-manager.support.ts";

describe("SessionManager", () => {
  let dir: string;

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "ancientvoid-sm-"));
  });
  afterAll(async () => {
    await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });

  it("2026-10-26: ohne Modellauswahl trägt die Session das Default-Modell der Registration", async () => {
    const dir = await mkdtemp(join(tmpdir(), "ancientvoid-sm-defaultmodel-"));
    // dummy verbietet Modellauswahl (modelChoice "none") — dieser Inline-
    // Adapter erlaubt sie, wie es pi/opencode/claude tun.
    const choosy: Adapter = {
      id: "choosy",
      version: "0.0.1",
      capabilities: () => ({
        reasoning: false,
        tools: false,
        cost: false,
        steer: true,
        usage: false,
        nativeDiscovery: "none",
        nativeResume: "none",
        features: basicFeatures({ modelChoice: "start" }),
      }),
      async start() {
        return { sessionId: "s" };
      },
      async steer() {
        return { ok: true };
      },
      async status() {
        return { state: "healthy" };
      },
      async stop() {},
    };
    try {
      const withDefault = new AdapterRegistry();
      withDefault.register("choosy", () => choosy, { model: "gpubox/halogen-qwen3.8-flash-next-uncensored-iq4xs" });
      const manager = createSessionManager({
                                           db: new HubDatabase(":memory:"),
                                           events: new EventStore(dir),
                                           adapters: withDefault,
                                           workers: new ProcessRunner(),
                                         });
      const record = await manager.create({ adapter: "choosy", project: dir, prompt: "x" });
      expect(record.model).toBe("gpubox/halogen-qwen3.8-flash-next-uncensored-iq4xs");
      const explicit = await manager.create({ adapter: "choosy", project: dir, prompt: "y", model: "other/mini" });
      expect(explicit.model).toBe("other/mini");
      const bare = new AdapterRegistry();
      bare.register("choosy", () => choosy); // keine Config → null, nie geraten
      const without = await createSessionManager({
                                                 db: new HubDatabase(":memory:"),
                                                 events: new EventStore(dir),
                                                 adapters: bare,
                                                 workers: new ProcessRunner(),
                                               }).create({
        adapter: "choosy",
        project: dir,
        prompt: "z",
      });
      expect(without.model).toBeNull();
    } finally {
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });

  it("creates a session, persists it and emits lifecycle events", async () => {
    const { manager } = makeManager(dir, { eventsPerSecond: 20, autoStopAfterEvents: 5 });
    try {
      const record = await manager.create({ adapter: "dummy", project: dir });
      expect(record.id).toBeTruthy();
      expect(record.status).toBe("working");
      await waitFor(async () => {
        const events = await manager.tail(record.id, 0);
        return events.filter((e) => e.type !== "system").length >= 5;
      });
      const events = await manager.tail(record.id, 0);
      const kinds = events.map((e) => (e.payload as { kind?: string }).kind);
      expect(kinds).toContain("session.created");
      expect(kinds).toContain("session.started");
      expect(events.filter((e) => e.type !== "system").length).toBeGreaterThanOrEqual(5);
    } finally {
      // BUG-0002: a thrown assertion above must never skip this. The dummy
      // adapter's generator is a real setInterval — an un-stopped one keeps
      // firing (and, once its temp dir is gone, keeps failing) for the rest
      // of the process, since vitest runs this whole suite in one fork.
      await manager.shutdown();
    }
  });

  it("ADR-0098: promptloser Start eines promptlessStartIdle-Adapters öffnet idle — ohne hängendes working", async () => {
    const db = new HubDatabase(":memory:");
    const store = new EventStore(dir);
    const registry = new AdapterRegistry();
    registry.register("dummy", createDummy, { eventsPerSecond: 20, autoStopAfterEvents: 3 });
    const idleAdapter: Adapter = {
      id: "idle-adapter",
      version: "0.0.1",
      capabilities: () => ({ promptDelivery: "next-turn", promptlessStartIdle: true, reasoning: false, tools: false, cost: false, steer: true, usage: false, nativeDiscovery: "none", nativeResume: "none", features: basicFeatures() }),
      start: async (_spec: SessionSpec, ctx: AdapterContext) => ({ sessionId: ctx.sessionId }),
      steer: async () => ({ ok: true }),
      status: async () => ({ state: "healthy", lastSeen: new Date().toISOString() }),
      stop: async () => undefined,
    };
    registry.register("idle-adapter", () => idleAdapter);
    const manager = createSessionManager({ db: db, events: store, adapters: registry, workers: new ProcessRunner() });
    try {
      const record = await manager.create({ adapter: "idle-adapter", project: dir });
      expect(record.status).toBe("idle");
      // Mit Prompt bleibt das bisherige Verhalten: der erste Zug läuft.
      const prompted = await manager.create({ adapter: "idle-adapter", project: dir, prompt: "los" });
      expect(prompted.status).toBe("working");
      // Und ein Adapter OHNE die Zusicherung bleibt wie bisher working (dummy generiert ja los).
      const plain = await manager.create({ adapter: "dummy", project: dir });
      expect(plain.status).toBe("working");
    } finally {
      await manager.shutdown();
    }
  });

  it("BUG-0235: drains queued input after the main turn while a background task remains active", async () => {
    const registry = new AdapterRegistry();
    let context: AdapterContext | undefined;
    const received: string[] = [];
    registry.register("streaming", () => ({
      id: "streaming",
      version: "0.0.1",
      capabilities: () => ({ ...createDummy().capabilities(), promptDelivery: "next-turn", midTurnInput: true }),
      start: async (_spec, ctx) => {
        context = ctx;
        return { sessionId: ctx.sessionId };
      },
      steer: async (_handle, input, ctx) => {
        if (input.kind === "prompt") {
          received.push(input.text);
          ctx.turn?.("working");
        }
        return { ok: true };
      },
      status: async () => ({ state: "healthy", lastSeen: new Date().toISOString() }),
      stop: async () => undefined,
    }));
    const manager = createSessionManager({
                                         db: new HubDatabase(":memory:"),
                                         events: new EventStore(dir),
                                         adapters: registry,
                                         workers: new ProcessRunner(),
                                       });
    try {
      const { id } = await manager.create({ adapter: "streaming", project: dir, prompt: "start" });
      context!.activity?.({ id: "task:long", kind: "agent", state: "running" });
      expect(await manager.steer(id, { kind: "prompt", text: "second" })).toMatchObject({ detail: "queued" });
      expect(await manager.steer(id, { kind: "prompt", text: "third" })).toMatchObject({ detail: "queued" });
      expect(received).toEqual([]);
      context!.turn?.("idle");
      await waitFor(async () => manager.queued(id).length === 1);
      expect(received).toEqual(["second"]);
      expect(manager.get(id)?.status).toBe("working");
      context!.turn?.("idle");
      await waitFor(async () => manager.queued(id).length === 0);
      expect(received).toEqual(["second", "third"]);
    } finally {
      await manager.shutdown();
    }
  });

  it("rejects unknown adapters loudly", async () => {
    const { manager } = makeManager(dir);
    await expect(manager.create({ adapter: "nope", project: dir })).rejects.toThrow(/unknown adapter/);
  });

  it("stops a session cleanly (status stopped, events persisted)", async () => {
    const { manager } = makeManager(dir, { eventsPerSecond: 10 });
    try {
      const record = await manager.create({ adapter: "dummy", project: dir });
      await new Promise((r) => setTimeout(r, 200));
      const ack = await manager.stop(record.id);
      expect(ack.ok).toBe(true);
      expect(manager.get(record.id)!.status).toBe("stopped");
    } finally {
      await manager.shutdown();
    }
  });

  it("T2.8: threads the calling device's identity ('actor') onto session.created/session.steer/session.stopped", async () => {
    const { manager } = makeManager(dir, { eventsPerSecond: 10 });
    try {
      const record = await manager.create({ adapter: "dummy", project: dir }, "pixel-9");
      await manager.steer(record.id, { kind: "resume" }, "pixel-9"); // dummy handles "resume" itself; still audited
      const ack = await manager.stop(record.id, "pixel-9");
      expect(ack.ok).toBe(true);
      const events = await manager.tail(record.id, 0);
      const created = events.find((e) => (e.payload as { kind?: string }).kind === "session.created");
      const steered = events.find((e) => (e.payload as { kind?: string }).kind === "session.steer");
      const stopped = events.find((e) => (e.payload as { kind?: string }).kind === "session.stopped");
      expect((created!.payload as { actor?: string }).actor).toBe("pixel-9");
      expect((steered!.payload as { actor?: string }).actor).toBe("pixel-9");
      expect((stopped!.payload as { actor?: string }).actor).toBe("pixel-9");
    } finally {
      await manager.shutdown();
    }
  });

  it("an error session stays continuable — the way back in is a new prompt (openStopped)", async () => {
    const { manager } = makeManager(dir, { eventsPerSecond: 10, autoStopAfterEvents: 1 });
    try {
      const record = await manager.create({ adapter: "dummy", project: dir });
      await manager.stop(record.id);
      // a dead run: crashed worker, hub restart — status error
      manager.get(record.id)!.status = "error";
      const ack = await manager.steer(record.id, { kind: "prompt", text: "Und weiter" });
      expect(ack.ok).toBe(true);
      const events = await manager.tail(record.id, 0);
      expect(events.some((e) => (e.payload as { kind?: string }).kind === "session.continued")).toBe(true);
    } finally {
      await manager.shutdown();
    }
  });

  it("delete removes a stopped session for good — events, row — and refuses a running one", async () => {
    const { manager, store } = makeManager(dir, { eventsPerSecond: 10 });
    try {
      const record = await manager.create({ adapter: "dummy", project: dir });
      await manager.stop(record.id);
      expect((await manager.tail(record.id, 0)).length).toBeGreaterThan(0);
      const ack = await manager.delete(record.id);
      expect(ack.ok).toBe(true);
      expect(manager.get(record.id)).toBeUndefined();
      expect(await store.replay(record.id)).toEqual([]);
      expect((await manager.delete(record.id)).ok).toBe(true);
      const running = await manager.create({ adapter: "dummy", project: dir, prompt: "läuft" });
      const refused = await manager.delete(running.id);
      expect(refused.ok).toBe(false);
      expect(refused.detail).toContain("stoppen");
      await manager.stop(running.id);
    } finally {
      await manager.shutdown();
    }
  });

  it("BUG-0246: delete räumt Notifications und Drafts der Session mit auf", async () => {
    const { manager, db } = makeManager(dir, { eventsPerSecond: 10 });
    try {
      const record = await manager.create({ adapter: "dummy", project: dir });
      await manager.stop(record.id);
      db.prepare("INSERT INTO notifications (session_id, level, title, detail, kind, created_at) VALUES (?, 'info', 't', null, 'test', ?)").run(record.id, new Date().toISOString());
      db.prepare("INSERT INTO drafts (session_id, text, attachment_ids, revision, updated_at) VALUES (?, 'x', '[]', 1, ?)").run(record.id, new Date().toISOString());
      expect((db.prepare("SELECT count(*) AS n FROM notifications WHERE session_id = ?").get(record.id) as { n: number }).n).toBe(1);
      expect((await manager.delete(record.id)).ok).toBe(true);
      expect((db.prepare("SELECT count(*) AS n FROM notifications WHERE session_id = ?").get(record.id) as { n: number }).n).toBe(0);
      expect((db.prepare("SELECT count(*) AS n FROM drafts WHERE session_id = ?").get(record.id) as { n: number }).n).toBe(0);
    } finally {
      await manager.shutdown();
    }
  });

  it("BUG-0226: notifications() liefert nichts jenseits des Horizonts und kappt Altzeilen", async () => {
    const { manager, db } = makeManager(dir, { eventsPerSecond: 10 });
    try {
      const record = await manager.create({ adapter: "dummy", project: dir });
      await manager.stop(record.id);
      const alt = new Date(Date.now() - 60 * 24 * 3600 * 1000).toISOString();
      const frisch = new Date().toISOString();
      db.prepare("INSERT INTO notifications (session_id, level, title, detail, kind, created_at) VALUES (?, 'info', 'uralt', null, 'test', ?)").run(record.id, alt);
      db.prepare("INSERT INTO notifications (session_id, level, title, detail, kind, created_at) VALUES (?, 'info', 'frisch', null, 'test', ?)").run(record.id, frisch);

      // Erste Frage der Glocke: nur Zeilen im Horizont, nie der Tabellenanfang.
      const page = manager.notifications(0);
      expect(page.items.map((n) => n.title)).toEqual(["frisch"]);

      // Retention: das Lesen kappt Zeilen jenseits des Horizonts.
      const uralt = db.prepare("SELECT count(*) AS n FROM notifications WHERE title = 'uralt'").get() as { n: number };
      const nochDa = db.prepare("SELECT count(*) AS n FROM notifications WHERE title = 'frisch'").get() as { n: number };
      expect(uralt.n).toBe(0);
      expect(nochDa.n).toBe(1);
    } finally {
      await manager.shutdown();
    }
  });

  it("BUG-0033: a refused steer says why in its session.steer event — the chat can show it", async () => {
    const db = new HubDatabase(":memory:");
    const store = new EventStore(dir);
    const registry = new AdapterRegistry();
    const refuser: Adapter = {
      id: "refuser",
      version: "0.0.1",
      capabilities: () => ({ reasoning: false, tools: false, cost: false, steer: true, usage: false, nativeDiscovery: "none" as const, nativeResume: "none" as const, features: basicFeatures({}) }),
      start: async (_spec: SessionSpec, ctx: AdapterContext) => {
        ctx.turn?.("working");
        return { sessionId: "x" };
      },
      steer: async () => ({ ok: false, detail: "refuser: der Zug läuft noch — erst anhalten oder abwarten" }),
      status: async () => ({ state: "healthy" as const }),
      stop: async () => {},
    };
    registry.register("refuser", () => refuser);
    const manager = createSessionManager({ db: db, events: store, adapters: registry, workers: new ProcessRunner() });
    try {
      const record = await manager.create({ adapter: "refuser", project: dir });
      const ack = await manager.steer(record.id, { kind: "prompt", text: "Wo hängst du?" });
      expect(ack.ok).toBe(false);
      const events = await manager.tail(record.id, 0);
      const steered = events.find((e) => (e.payload as { kind?: string }).kind === "session.steer");
      expect((steered!.payload as { ok?: boolean }).ok).toBe(false);
      expect((steered!.payload as { detail?: string }).detail).toContain("läuft noch");
    } finally {
      await manager.shutdown();
    }
  });

  it("T2.8: actor is null when the caller omits it — every pre-T2.8 call site, honestly, not guessed", async () => {
    const { manager } = makeManager(dir, { eventsPerSecond: 10 });
    try {
      const record = await manager.create({ adapter: "dummy", project: dir });
      const events = await manager.tail(record.id, 0);
      const created = events.find((e) => (e.payload as { kind?: string }).kind === "session.created");
      expect((created!.payload as { actor?: string | null }).actor).toBeNull();
    } finally {
      await manager.shutdown();
    }
  });

  it("steer prompts flow through the adapter", async () => {
    const { manager } = makeManager(dir, { eventsPerSecond: 5 });
    try {
      const record = await manager.create({ adapter: "dummy", project: dir });
      const ack = await manager.steer(record.id, { kind: "prompt", text: "hallo" });
      expect(ack.ok).toBe(true);
      const events = await manager.tail(record.id, 0);
      expect(events.some((e) => e.type === "user" && e.summary.includes("hallo"))).toBe(true);
    } finally {
      await manager.shutdown();
    }
  });

  it("records start failures as session.start_failed + status error", async () => {
    const { manager } = makeManager(dir, { failStart: true });
    try {
      const record = await manager.create({ adapter: "dummy", project: dir });
      expect(record.status).toBe("error");
      const events = await manager.tail(record.id, 0);
      expect(events.some((e) => (e.payload as { kind?: string }).kind === "session.start_failed")).toBe(true);
    } finally {
      await manager.shutdown();
    }
  });

});
