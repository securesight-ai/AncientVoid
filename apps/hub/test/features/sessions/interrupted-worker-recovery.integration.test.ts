import { afterEach, describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { basicFeatures, type Adapter, type AdapterContext, type WorkerInfo, type WorkerProcess, type WorkerRunner } from "@ancientvoid/contracts";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { createSessionManager } from "../../../test/support/session-manager.ts";
import { HubDatabase } from "../../../src/composition/db.ts";

/**
 * BUG-0428: Ein Zug, der am Provider-Limit endet, stellt die Sitzung auf `interrupted`,
 * ihr persistenter Worker läuft weiter (codex app-server, omp, claude). Der Wiederanlauf
 * nahm ihn nicht an — und der Aufräumschritt am Ende von recoverAll() entfernte ihn.
 * ADR-0050 Regel 2 gilt auch hier: ein persistenter Worker wird beim Start übernommen.
 */

const cleanup: (() => Promise<void>)[] = [];
afterEach(async () => { for (const dispose of cleanup.splice(0).reverse()) await dispose(); });

const proc: WorkerProcess = { onStdout() {}, onStderr() {}, onExit() {}, write() {}, kill: async () => {}, exited: async () => ({ code: null }) };

async function fixture(options: { recoverThrows?: boolean } = {}) {
  const dir = await mkdtemp(join(tmpdir(), "av-interrupted-worker-"));
  const db = new HubDatabase(join(dir, "hub.db"));
  const store = new EventStore(dir);
  let ctx!: AdapterContext;
  let worker: WorkerInfo | null = null;
  const adopted: (string | null)[] = [];
  const runner: WorkerRunner = {
    kind: "test", isAvailable: async () => true,
    list: async () => (worker ? [worker] : []),
    async spawn() {
      worker = { name: ctx.sessionId, fullName: `ancientvoid-${ctx.sessionId}`, sessionId: ctx.sessionId };
      return proc;
    },
    adopt: async (id) => (worker?.sessionId === id ? proc : null),
    // Wie der tmux-Runner: alles Eigene ohne übernommene Sitzung wird entfernt.
    reapOrphans: async (keep) => {
      if (!worker || keep.includes(worker.sessionId ?? "")) return [];
      const gone = worker.fullName;
      worker = null;
      return [gone];
    },
    killByName: async () => { worker = null; },
  };
  const adapter: Adapter = {
    id: "limit-test", version: "1",
    capabilities: () => ({ reasoning: false, tools: false, cost: false, usage: false, steer: true, nativeDiscovery: "none", nativeResume: "none", features: basicFeatures({ followUp: true, interrupt: true }) }),
    async start(_spec, context) {
      ctx = context;
      ctx.emit({ type: "system", summary: "native id", payload: { nativeSessionId: "native-123" } });
      await ctx.spawnWorker(["test-worker"], { persistent: true });
      return { sessionId: ctx.sessionId };
    },
    async recover(id, _seq, context) {
      if (options.recoverThrows) throw new Error("adopt failed");
      adopted.push((await context.adoptWorker?.({ persistent: true })) ? id : null);
      return { sessionId: id };
    },
    steer: async () => ({ ok: true }), status: async () => ({ state: "healthy" }), stop: async () => {},
  };
  const registry = new AdapterRegistry();
  registry.register(adapter.id, () => adapter);
  const manager = createSessionManager({ db, events: store, adapters: registry, workers: runner });
  const second = () => createSessionManager({ db, events: new EventStore(dir), adapters: registry, workers: runner });
  cleanup.push(async () => { db.close(); await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); });
  const record = await manager.create({ adapter: adapter.id, project: dir, prompt: "arbeit" });
  const events = () => manager.tail(record.id, 0);
  const wait = async (check: () => Promise<boolean>, what: string) => {
    for (let i = 0; i < 200; i++) { if (await check()) return; await new Promise((r) => setTimeout(r, 10)); }
    throw new Error(`timed out: ${what} — Stand ${manager.get(record.id)?.status}, Journal ${(await events()).map((e) => e.payload.kind).join(" ")}`);
  };
  // Ein Zug, der am Limit stirbt, ohne dass der Worker endet (wie bei limit-auto-resume.test.ts).
  const hitLimit = async () => {
    ctx.emit({ type: "system", summary: "Fehler", payload: { kind: "provider.error", category: "quota" } });
    for (let i = 0; i < 100 && !(await events()).some((e) => e.payload.kind === "provider.error"); i++) {
      await new Promise((r) => setTimeout(r, 10));
    }
    ctx.turn?.("idle");
  };
  const interruptedAtLimit = async () => {
    await manager.setAutoResumeOnLimit(record.id, true, "phone");
    await hitLimit();
    await wait(async () => manager.get(record.id)?.status === "interrupted", "interrupted");
  };
  const crash = () => manager.shutdown({ keepWorkers: true });
  return { second, record: () => record, wait, interruptedAtLimit, crash, adopted: () => adopted, workerAlive: () => worker !== null, workerGone: () => { worker = null; } };
}

describe("BUG-0428 — der Worker einer unterbrochenen Sitzung überlebt den Neustart", () => {
  it("recoverAll() nimmt ihn an, und der Aufräumschritt lässt ihn in Ruhe", async () => {
    const f = await fixture();
    await f.interruptedAtLimit();
    expect(f.workerAlive()).toBe(true);
    await f.crash();

    const hub = f.second();
    cleanup.push(() => hub.shutdown({ keepWorkers: true }));
    const result = await hub.recoverAll();
    expect(result).toMatchObject({ recovered: 1, failed: 0, uncontrolled: 0 });
    expect(result.reaped).toEqual([]);
    expect(f.adopted()).toEqual([f.record().id]);
    expect(f.workerAlive()).toBe(true);
    expect(hub.get(f.record().id)?.status).toBe("interrupted");
  });

  it("die Wiederaufnahme der Limit-Sitzung ist danach weiter eingeplant", async () => {
    const f = await fixture();
    await f.interruptedAtLimit();
    await f.crash();
    const hub = f.second();
    cleanup.push(() => hub.shutdown({ keepWorkers: true }));
    await hub.recoverAll();
    // Ohne Freigabezeit des Providers endet der Versuch sichtbar — er findet statt.
    await f.wait(async () => (await hub.tail(f.record().id, 0)).some((e) => e.payload.kind === "session.recovery_blocked"), "recovery_blocked");
  });

  it("ohne lebenden Worker bleibt es beim bisherigen Weg: nichts angenommen, nichts gestartet", async () => {
    const f = await fixture();
    await f.interruptedAtLimit();
    f.workerGone();
    await f.crash();

    const hub = f.second();
    cleanup.push(() => hub.shutdown({ keepWorkers: true }));
    const result = await hub.recoverAll();
    expect(result).toMatchObject({ recovered: 1, failed: 0, uncontrolled: 0, reaped: [] });
    expect(f.adopted()).toEqual([]);
    expect(hub.get(f.record().id)?.status).toBe("interrupted");
  });

  it("scheitert die Übernahme, bleibt die Sitzung steuerbar und der Fehler steht im Journal", async () => {
    const f = await fixture({ recoverThrows: true });
    await f.interruptedAtLimit();
    await f.crash();

    const hub = f.second();
    cleanup.push(() => hub.shutdown({ keepWorkers: true }));
    const result = await hub.recoverAll();
    expect(result).toMatchObject({ recovered: 1, failed: 0, uncontrolled: 0, reaped: [`ancientvoid-${f.record().id}`] });
    expect(hub.get(f.record().id)?.status).toBe("interrupted");
    expect(hub.get(f.record().id)?.controlMode).not.toBe("observed");
    expect((await hub.tail(f.record().id, 0)).findLast((e) => e.payload.kind === "session.recovery_failed")?.payload).toMatchObject({ reason: "adopt failed" });
  });
});
