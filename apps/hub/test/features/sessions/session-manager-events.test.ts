import { basicFeatures, type Adapter, type SessionSpec } from "@ancientvoid/contracts";
import { describe, expect, it, beforeAll, afterAll } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import type { SessionsService as SessionManager } from "../../../src/features/sessions/application/sessions-service.ts";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { HubDatabase } from "../../../src/composition/db.ts";
import { ProcessRunner } from "@ancientvoid/workers";
import { createSessionManager } from "../../../../../apps/hub/test/support/session-manager.ts";
import { makeManager, waitFor } from "./session-manager.support.ts";

describe("SessionManager — Ereignisse, Abonnenten, K7", () => {
  let dir: string;

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "ancientvoid-sm-"));
  });
  afterAll(async () => {
    await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });

  it("BUG-0126: repair drops a stale native binding and continues with a context draft from the tail", async () => {
    const dir2 = await mkdtemp(join(tmpdir(), "ancientvoid-sm-repair-"));
    let lost = false;
    const specs: SessionSpec[] = [];
    const flaky: Adapter = {
      id: "flaky",
      version: "0.0.1",
      capabilities: () => ({ reasoning: false, tools: false, cost: false, steer: true, usage: false, nativeDiscovery: "none", nativeResume: "none", features: basicFeatures({ followUp: true }) }),
      async start(spec, ctx) {
        specs.push(spec);
        const resume = ((spec.args ?? {}) as { resumeSessionId?: unknown }).resumeSessionId;
        // maki live 2026-11-11: the agent no longer knows the old id —
        // every start that carries it dies, the session bricked.
        if (lost && resume === "native_weg") throw new Error("Resource not found: not found: native_weg");
        // phase 1 (original run) binds native_weg; the repaired run binds a fresh id
        const fresh = lost && resume === undefined;
        ctx.emit({ type: "system", summary: `flaky · Session ${fresh ? "native_neu" : "native_weg"}`, payload: { kind: "acp.native_session", nativeSessionId: fresh ? "native_neu" : "native_weg" } });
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
    const db = new HubDatabase(":memory:");
    const store = new EventStore(dir2);
    const registry = new AdapterRegistry();
    registry.register("flaky", () => flaky);
    const manager = createSessionManager({ db: db, events: store, adapters: registry, workers: new ProcessRunner() });
    try {
      const record = await manager.create({ adapter: "flaky", project: dir2, prompt: "Fenster-Drag reparieren" });
      await manager.stop(record.id, "tester");
      // the agent's store lost the session — a prompt now loops on start_failed
      lost = true;
      const bricked = await manager.steer(record.id, { kind: "prompt", text: "Bitte setze die unterbrochene Arbeit fort." }, "jan-pixel");
      expect(bricked.ok).toBe(false);
      const tail = await manager.tail(record.id, 0);
      expect(tail.some((e) => (e.payload as { kind?: string }).kind === "session.start_failed")).toBe(true);

      // the draft names the real reason — not a generic provider hiccup
      const draft = await manager.handoverDraft(record.id);
      expect(draft.reason).toMatchObject({ category: "session", title: "Provider-Session verloren" });

      // only humans repair
      expect((await manager.repair(record.id, "agent:mpi")).ok).toBe(false);

      const repaired = await manager.repair(record.id, "jan-pixel");
      expect(repaired.ok).toBe(true);
      const events = await manager.tail(record.id, 0);
      expect(events.some((e) => (e.payload as { kind?: string }).kind === "session.native_binding_dropped" && (e.payload as { staleNativeId?: string }).staleNativeId === "native_weg")).toBe(true);
      expect(events.some((e) => (e.payload as { kind?: string }).kind === "session.resume_without_native_id")).toBe(true);
      expect(events.some((e) => (e.payload as { kind?: string }).kind === "session.continued")).toBe(true);
      // the repaired run started WITHOUT the dead id and with the handover text
      const last = specs.at(-1)!;
      expect((last.args ?? {}).resumeSessionId).toBeUndefined();
      expect(last.prompt).toContain("Übergabe");
      expect(last.prompt).toContain("Fenster-Drag reparieren");
      // the fresh binding follows the new announce (K7 fold)
      expect(manager.get(record.id)?.nativeSessionId).toBe("native_neu");
      expect(manager.get(record.id)?.status).toBe("working");
    } finally {
      await manager.shutdown();
      await rm(dir2, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });

  it("AI-P0-5: a transient append failure sets status error AND surfaces a visible error event", async () => {
    // Der Dummy sendet ohne Ende: sonst sind bei langsamem create() alle Ereignisse durch, bevor der Fehler eingebaut ist.
    const { manager, store } = makeManager(dir, { eventsPerSecond: 20, autoStopAfterEvents: 0 });
    try {
      const record = await manager.create({ adapter: "dummy", project: dir });
      // Fail exactly the NEXT append (the dummy's first generated event),
      // then behave normally — simulates a one-off I/O hiccup rather than
      // a permanently broken store.
      const realAppend = store.append.bind(store);
      let failedOnce = false;
      store.append = (sessionId, events) => {
        if (!failedOnce) {
          failedOnce = true;
          return Promise.reject(new Error("simulated transient append failure"));
        }
        return realAppend(sessionId, events);
      };

      await waitFor(async () => {
        const events = await manager.tail(record.id, 0);
        return events.some((e) => e.type === "error");
      });

      const events = await manager.tail(record.id, 0);
      const errorEvent = events.find((e) => e.type === "error");
      expect(errorEvent?.summary).toContain("simulated transient append failure");
      expect(manager.get(record.id)!.status).toBe("error");
    } finally {
      await manager.shutdown();
    }
  });

  it("AI-P0-5: a permanent append failure still persists status error without crashing", async () => {
    const { manager, store } = makeManager(dir, { eventsPerSecond: 20, autoStopAfterEvents: 0 });
    try {
      const record = await manager.create({ adapter: "dummy", project: dir });
      await waitFor(async () => (await manager.tail(record.id, 0)).length > 0);
      // Every append fails from here on (e.g. disk gone) — both the
      // original emit AND handleEmitFailure's own follow-up event fail.
      // Must not throw/crash the adapter's fire-and-forget emit() caller.
      store.append = () => Promise.reject(new Error("simulated permanent append failure"));

      await waitFor(async () => manager.get(record.id)!.status === "error");
      expect(manager.get(record.id)!.status).toBe("error");
    } finally {
      await manager.shutdown();
    }
  });

  it("subscribers receive live event batches", async () => {
    const { manager } = makeManager(dir, { eventsPerSecond: 30 });
    try {
      const record = await manager.create({ adapter: "dummy", project: dir });
      const seen: number[] = [];
      manager.subscribe(record.id, (events) => seen.push(...events.map((e) => e.seq)));
      await new Promise((r) => setTimeout(r, 500));
      expect(seen.length).toBeGreaterThan(3);
    } finally {
      await manager.shutdown();
    }
  });

  it("BUG-0092: nach Recovery läuft für beendete Züge keine Generation mehr", async () => {
    const kdir = await mkdtemp(join(tmpdir(), "ancientvoid-k7-idle-"));
    let second: ReturnType<typeof makeManager> | undefined;
    let first: ReturnType<typeof makeManager> | undefined;
    try {
      first = makeManager(kdir, { eventsPerSecond: 100, autoStopAfterEvents: 3 }, "k7-idle.db");
      const firstManager = first.manager;
      const ids = await Promise.all(
        Array.from({ length: 3 }, (_, i) => firstManager.create({ adapter: "dummy", project: kdir, prompt: `job ${i}` })),
      );
      // Zug-Ende abwarten: auto-stop UND der damit gemeldete Status idle
      // (ctx.turn("idle") — BUG-0092) müssen persistiert sein.
      await waitFor(async () => {
        for (const r of ids) if (firstManager.get(r.id)?.status !== "idle") return false;
        return true;
      });
      await first.store.flush();
      const before = new Map<string, number>(ids.map((r) => [r.id, 0]));
      for (const r of ids) before.set(r.id, (await firstManager.tail(r.id, 0)).length);

      // Hohe Event-Rate: Falls die Recovery fälschlich eine Generation
      // startet (10-ms-Intervall bei 100/s), hat sie im Fenster unten sicher
      // emittiert.
      second = makeManager(kdir, { eventsPerSecond: 100 }, "k7-idle.db");
      await second.manager.recoverAll();
      // Bewusstes Zeitfenster: beweist, dass NICHTS läuft (Abwesenheit über
      // Zeit, kein Rennen um einen frühen Lesezeitpunkt).
      await new Promise((r) => setTimeout(r, 300));
      for (const r of ids) {
        const after = await second!.manager.tail(r.id, 0);
        expect(after.slice(before.get(r.id)!).every((e) => e.type === "system"), `non-system events after recovery in ${r.id}`).toBe(true);
        expect(after.some((e) => e.summary === "dummy: generation restarted after recovery"), `generator restarted in ${r.id}`).toBe(false);
        expect(second!.manager.get(r.id)?.status).toBe("idle");
      }
    } finally {
      await second?.manager.shutdown().catch(() => undefined);
      await first?.manager.shutdown().catch(() => undefined);
      await rm(kdir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });

  it("K7 (AC-P0-1): recovers 5 concurrent sessions, byte-identical, restore < 3s", async () => {
    const SESSION_COUNT = 5;
    const first = makeManager(dir, { eventsPerSecond: 20, autoStopAfterEvents: 10 }, "k7-5.db");
    let secondManager: SessionManager | undefined;
    try {
      const records = await Promise.all(
        Array.from({ length: SESSION_COUNT }, () => first.manager.create({ adapter: "dummy", project: dir })),
      );

      // Wait for every session's own stop signal instead of a fixed sleep —
      // see BUG-0001: a sleep-then-snapshot race lets a straggling event
      // land between the "before" read below and the hard cut.
      await waitFor(async () => {
        for (const record of records) {
          const events = await first.manager.tail(record.id, 0);
          if (!events.some((e) => e.type === "system" && e.summary === "dummy: auto-stop reached")) return false;
        }
        return true;
      });
      await first.store.flush();

      const eventsBefore = new Map<string, number>();
      for (const record of records) {
        const count = (await first.manager.tail(record.id, 0)).length;
        expect(count).toBeGreaterThan(5);
        eventsBefore.set(record.id, count);
      }

      // Hard cut: no graceful shutdown of `first` — new manager instance
      // must restore state from the SAME on-disk artifacts (sqlite + jsonl
      // + snapshot) for all 5 sessions at once. Each session's generator
      // already self-stopped above (autoStopAfterEvents), so none needs
      // cleanup here.
      const second = makeManager(dir, { eventsPerSecond: 20 }, "k7-5.db");
      secondManager = second.manager;
      const t0 = performance.now();
      const { recovered } = await second.manager.recoverAll();
      const elapsedMs = performance.now() - t0;

      // AC-P0-1 as a real assertion, not the console.warn session-manager.ts
      // itself falls back to — a restore that's merely logged as slow was
      // never actually gated on the "< 3 s" requirement.
      expect(recovered).toBeGreaterThanOrEqual(SESSION_COUNT);
      expect(elapsedMs).toBeLessThan(3000);

      for (const record of records) {
        const before = eventsBefore.get(record.id)!;
        const eventsAfter = await second.manager.tail(record.id, 0);
        // Pre-crash stream is preserved byte-identically …
        expect(eventsAfter.slice(0, before).map((e) => e.seq)).toEqual(
          Array.from({ length: before }, (_, i) => i + 1),
        );
        // … and recovery may only append audit events after it.
        expect(eventsAfter.length).toBeGreaterThanOrEqual(before);
        expect(eventsAfter.slice(before).every((e) => e.type === "system")).toBe(true);
      }
    } finally {
      // BUG-0002: `recover()` restarts each dummy generator with
      // `autoStopAfterEvents` defaulting to 0 (endless). If any expect()
      // above throws, this used to be skipped, leaving up to 5 infinite,
      // unref'd setIntervals running for the rest of the whole test
      // process (all files share one fork).
      await secondManager?.shutdown();
    }
  });

  it("T1.5/ADR-0003: accumulates costUsd across events and bumps updatedAt on activity", async () => {
    const db = new HubDatabase(":memory:");
    const store = new EventStore(dir);
    const registry = new AdapterRegistry();
    // Minimal inline adapter — the dummy adapter has no costUsd capability,
    // and this needs a controlled costUsd-bearing EmittedEvent per turn.
    registry.register("cost-test", () => ({
      id: "cost-test",
      version: "0.0.1",
      capabilities: () => ({ reasoning: false, tools: false, cost: true, steer: true, usage: false, nativeDiscovery: "none", nativeResume: "none", features: basicFeatures({ followUp: true, interrupt: true }) }),
      async start(_spec, ctx) {
        ctx.emit({ type: "system", summary: "turn 1", payload: {}, costUsd: 0.01 });
        return { sessionId: ctx.sessionId };
      },
      async steer(handle, input, ctx) {
        if (input.kind === "prompt") ctx.emit({ type: "system", summary: "turn 2", payload: {}, costUsd: 0.02 });
        return { ok: true };
      },
      async status() {
        return { state: "healthy" as const };
      },
      async stop() {},
    }));
    const manager = createSessionManager({ db: db, events: store, adapters: registry, workers: new ProcessRunner() });
    try {
      const record = await manager.create({ adapter: "cost-test", project: dir });
      await waitFor(async () => (await manager.tail(record.id, 0)).some((e) => e.costUsd === 0.01));
      const createdAt = manager.get(record.id)!.updatedAt;

      await new Promise((r) => setTimeout(r, 5)); // ensure a distinguishable later timestamp
      await manager.steer(record.id, { kind: "prompt", text: "go" });
      await waitFor(async () => (await manager.tail(record.id, 0)).some((e) => e.costUsd === 0.02));

      const after = manager.get(record.id)!;
      expect(after.costUsd).toBeCloseTo(0.03, 6); // 0.01 + 0.02, summed not overwritten
      expect(after.updatedAt >= createdAt).toBe(true); // ISO-8601 sorts lexicographically
    } finally {
      await manager.shutdown();
    }
  });

});
