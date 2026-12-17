import { basicFeatures } from "@ancientvoid/contracts";
import { ProcessRunner } from "@ancientvoid/workers";
import { afterEach, describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { HubDatabase } from "../../../src/composition/db.ts";
import { createSessionManager } from "../../support/session-manager.ts";
import { waitFor } from "./session-manager.support.ts";

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
}

function deferred<T>(): Deferred<T> {
  // Executor-Form: lib ist ES2023, Promise.withResolvers noch nicht typisiert.
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => { resolve = res; });
  return { promise, resolve };
}

/**
 * BUG-0392: Naht wie die Route (`POST /stop` → `api.stop` → SessionHalt.stop).
 * Der Adapter-Stop hängt an einem Gate, damit gleichzeitige Anfragen wirklich
 * überlappen — kein setTimeout, das Gate wird explizit geöffnet.
 */
describe("SessionHalt — Stop ist idempotent (BUG-0392)", () => {
  const dirs: string[] = [];
  const managers: Array<{ shutdown: () => Promise<void> }> = [];

  afterEach(async () => {
    for (const manager of managers.splice(0)) await manager.shutdown();
    for (const dir of dirs.splice(0)) await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });

  async function runningSession() {
    const dir = await mkdtemp(join(tmpdir(), "ancientvoid-halt-"));
    dirs.push(dir);
    const gate = deferred<void>();
    const stopCalls = { count: 0 };
    const registry = new AdapterRegistry();
    registry.register("halt-test", () => ({
      id: "halt-test",
      version: "0.0.1",
      capabilities: () => ({ reasoning: false, tools: false, cost: false, steer: true, usage: false, nativeDiscovery: "none", nativeResume: "none", features: basicFeatures({ followUp: true, interrupt: true }) }),
      async start(_spec, ctx) {
        return { sessionId: ctx.sessionId };
      },
      async steer() {
        return { ok: true };
      },
      async status() {
        return { state: "healthy" as const };
      },
      async stop() {
        stopCalls.count += 1;
        await gate.promise;
      },
    }));
    const manager = createSessionManager({ db: new HubDatabase(":memory:"), events: new EventStore(dir), adapters: registry, workers: new ProcessRunner() });
    managers.push(manager);
    const record = await manager.create({ adapter: "halt-test", project: dir });
    await waitFor(async () => (await manager.tail(record.id, 0)).some((e) => (e.payload as { kind?: string }).kind === "session.created"));
    return { manager, record, gate, stopCalls, stoppedCount: async () => (await manager.tail(record.id, 0)).filter((e) => (e.payload as { kind?: string }).kind === "session.stopped").length };
  }

  it("drei gleichzeitige Stops: alle ok, genau ein session.stopped, ein Adapter-Stop", async () => {
    const { manager, record, gate, stopCalls, stoppedCount } = await runningSession();

    const stops = [manager.stop(record.id, "a"), manager.stop(record.id, "b"), manager.stop(record.id, "c")];
    await waitFor(async () => stopCalls.count > 0);
    // Die zwei nachkommenden Stops dürfen den Adapter nicht ein zweites Mal anfassen.
    expect(stopCalls.count).toBe(1);
    gate.resolve();

    const acks = await Promise.all(stops);
    expect(acks.every((ack) => ack.ok)).toBe(true);
    expect(stopCalls.count).toBe(1);
    expect(await stoppedCount()).toBe(1);
    expect(manager.get(record.id)!.status).toBe("stopped");
  });

  it("nach einem abgeschlossenen Stop meldet ein weiterer Stop ok ohne zweites session.stopped", async () => {
    const { manager, record, gate, stopCalls, stoppedCount } = await runningSession();

    const first = manager.stop(record.id, "a");
    gate.resolve();
    expect((await first).ok).toBe(true);
    await waitFor(async () => (await stoppedCount()) === 1);

    expect(await manager.stop(record.id, "b")).toEqual({ ok: true });
    expect(stopCalls.count).toBe(1);
    expect(await stoppedCount()).toBe(1);
  });

  it("Kontrolle: Stop und Löschen gleichzeitig → genau ein session.stopped, Löschen mit 409-Hinweis", async () => {
    const { manager, record, gate, stopCalls, stoppedCount } = await runningSession();

    const stop = manager.stop(record.id, "a");
    await waitFor(async () => stopCalls.count > 0);
    expect(manager.get(record.id)!.status).toBe("stopping");

    const deletion = await manager.delete(record.id, "b");
    expect(deletion.ok).toBe(false);
    expect(deletion.detail).toMatch(/gestoppt/);

    gate.resolve();
    expect((await stop).ok).toBe(true);
    expect(await stoppedCount()).toBe(1);
    expect(manager.get(record.id)).toBeDefined();
  });
});
