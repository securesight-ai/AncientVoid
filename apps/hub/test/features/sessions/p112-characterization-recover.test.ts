import { describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  basicFeatures,
  type Adapter,
  type WorkerInfo,
  type WorkerProcess,
  type WorkerRunner,
  type WorkerSpec,
} from "@ancientvoid/contracts";
import { ProcessRunner } from "@ancientvoid/workers";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { HubDatabase } from "../../../src/composition/db.ts";
import type { SessionsService as SessionManager } from "../../../src/features/sessions/application/sessions-service.ts";
import { createSessionManager } from "../../../../../apps/hub/test/support/session-manager.ts";

/**
 * EPIC-P112 T112.45 (übernommen aus P101 T101.17): Charakterisierung Stop vs. Native-Binding und
 * recoverAll mit überlebendem Worker (Lücken aus T101.2).
 */

async function waitFor(check: () => boolean | Promise<boolean>, ms = 4000): Promise<void> {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    if (await check()) return;
    await new Promise((r) => setTimeout(r, 15));
  }
  throw new Error("waitFor: Bedingung nicht erfüllt");
}

const kinds = async (sessions: SessionManager, id: string) =>
  (await sessions.tail(id, 0)).map((e) => (e.payload as { kind?: string }).kind).filter(Boolean);

function idleProc(): WorkerProcess {
  const exits = new Set<(code: number | null) => void>();
  return {
    pid: 4242,
    stdinMode: "pipe",
    onStdout: () => {},
    onStderr: () => {},
    onExit: (cb) => {
      exits.add(cb);
    },
    write: () => {},
    kill: async () => {
      for (const cb of exits) cb(0);
    },
    exited: async () => ({ code: 0 }),
  };
}

/** Runner whose workers outlive a hub restart — ProcessRunner cannot. */
function survivingRunner(): WorkerRunner & { alive: Map<string, WorkerProcess>; reaped: string[] } {
  const alive = new Map<string, WorkerProcess>();
  const reaped: string[] = [];
  return {
    kind: "surviving-fake",
    alive,
    reaped,
    async isAvailable() {
      return true;
    },
    async spawn(spec: WorkerSpec) {
      const proc = idleProc();
      alive.set(spec.sessionId ?? spec.name, proc);
      return proc;
    },
    async list(): Promise<WorkerInfo[]> {
      return [...alive.keys()].map((id) => ({ name: id, fullName: id, sessionId: id }));
    },
    async killByName(fullName: string) {
      alive.delete(fullName);
    },
    async reapOrphans(keep: readonly string[]) {
      for (const id of [...alive.keys()]) {
        if (!keep.includes(id)) {
          alive.delete(id);
          reaped.push(id);
        }
      }
      return [...reaped];
    },
    async adopt(sessionId: string) {
      return alive.get(sessionId) ?? null;
    },
  };
}

describe("T112.45 Charakterisierung — Stop vs. Native-Binding", () => {
  it("stop behält nativeSessionId; repair verwirft die tote Bindung sichtbar und startet ohne sie", async () => {
    const dir = await mkdtemp(join(tmpdir(), "ancientvoid-p112-native-"));
    let phase: "live" | "repair" = "live";
    const resumes: Array<string | undefined> = [];
    const adapter: Adapter = {
      id: "nativey",
      version: "0.0.1",
      capabilities: () => ({
        reasoning: false,
        tools: false,
        cost: false,
        steer: true,
        usage: false,
        nativeDiscovery: "none",
        nativeResume: "native",
        resume: { argv: ["nativey", "--resume", "{sessionId}"], ref: "native", hub: true, auto: true },
        features: basicFeatures({ followUp: true }),
      }),
      async start(spec, ctx) {
        const resume = ((spec.args ?? {}) as { resumeSessionId?: string }).resumeSessionId;
        resumes.push(resume);
        const id = phase === "live" ? "native-keep" : "native-fresh";
        ctx.emit({ type: "system", summary: "native", payload: { kind: "acp.native_session", nativeSessionId: id } });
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
    const registry = new AdapterRegistry();
    registry.register("nativey", () => adapter);
    const sessions = createSessionManager({
                                          db: new HubDatabase(":memory:"),
                                          events: new EventStore(dir),
                                          adapters: registry,
                                          workers: new ProcessRunner(),
                                        });
    try {
      const rec = await sessions.create({ adapter: "nativey", project: dir, prompt: "x" });
      await waitFor(() => sessions.get(rec.id)?.nativeSessionId === "native-keep");
      await sessions.stop(rec.id, "jan");
      expect(sessions.get(rec.id)?.status).toBe("stopped");
      expect(sessions.get(rec.id)?.nativeSessionId).toBe("native-keep");

      phase = "repair";
      const repaired = await sessions.repair(rec.id, "jan");
      expect(repaired.ok).toBe(true);
      const drop = (await sessions.tail(rec.id, 0)).find((e) => (e.payload as { kind?: string }).kind === "session.native_binding_dropped");
      expect(drop?.payload).toMatchObject({ kind: "session.native_binding_dropped", staleNativeId: "native-keep" });
      expect(resumes.at(-1)).toBeUndefined();
      expect(sessions.get(rec.id)?.nativeSessionId).toBe("native-fresh");
    } finally {
      await sessions.shutdown();
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });
});

describe("T112.45 Charakterisierung — recoverAll mit überlebendem Worker", () => {
  it("Adoption hält die Session steuerbar und schützt den Worker vor reapOrphans", async () => {
    const dir = await mkdtemp(join(tmpdir(), "ancientvoid-p112-survive-"));
    const file = join(dir, "hub.db");
    const runner = survivingRunner();
    const makeAdapter = (): Adapter => ({
      id: "persist",
      version: "0.0.1",
      capabilities: () => ({
        reasoning: false,
        tools: false,
        cost: false,
        steer: true,
        usage: false,
        nativeDiscovery: "none",
        nativeResume: "none",
        features: basicFeatures(),
      }),
      async start(_s, ctx) {
        await ctx.spawnWorker(["true"], { persistent: true });
        return { sessionId: ctx.sessionId };
      },
      async recover(sessionId, _seq, ctx) {
        const proc = (await ctx.adoptWorker?.({ persistent: true })) ?? null;
        return proc ? { sessionId } : null;
      },
      async steer() {
        return { ok: true };
      },
      async status() {
        return { state: "healthy" };
      },
      async stop() {},
    });
    const registry = new AdapterRegistry();
    registry.register("persist", makeAdapter);
    const first = createSessionManager({
                                       db: new HubDatabase(file),
                                       events: new EventStore(dir),
                                       adapters: registry,
                                       workers: runner,
                                     });
    const rec = await first.create({ adapter: "persist", project: dir, prompt: "läuft" });
    expect(runner.alive.has(rec.id)).toBe(true);
    await first.shutdown({ keepWorkers: true });

    const secondRegistry = new AdapterRegistry();
    secondRegistry.register("persist", makeAdapter);
    const second = createSessionManager({
                                        db: new HubDatabase(file),
                                        events: new EventStore(dir),
                                        adapters: secondRegistry,
                                        workers: runner,
                                      });
    try {
      const result = await second.recoverAll();
      expect(result).toMatchObject({ recovered: 1, failed: 0, uncontrolled: 0 });
      expect(runner.reaped).not.toContain(rec.id);
      expect(runner.alive.has(rec.id)).toBe(true);
      expect(await kinds(second, rec.id)).toEqual(expect.arrayContaining(["session.recovered"]));
      const recovered = (await second.tail(rec.id, 0)).find((e) => (e.payload as { kind?: string }).kind === "session.recovered");
      expect(recovered?.payload).toMatchObject({ controllable: true });
      expect((await second.steer(rec.id, { kind: "prompt", text: "weiter" })).ok).toBe(true);
    } finally {
      await second.shutdown();
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });

  it("ohne Adoption: working → interrupted/uncontrolled, Worker wird geerntet", async () => {
    const dir = await mkdtemp(join(tmpdir(), "ancientvoid-p112-nosurvive-"));
    const file = join(dir, "hub.db");
    const runner = survivingRunner();
    const makeAdapter = (adopt: boolean): Adapter => ({
      id: "orphan",
      version: "0.0.1",
      capabilities: () => ({
        reasoning: false,
        tools: false,
        cost: false,
        steer: true,
        usage: false,
        nativeDiscovery: "none",
        nativeResume: "none",
        features: basicFeatures(),
      }),
      async start(_s, ctx) {
        await ctx.spawnWorker(["true"], { persistent: true });
        return { sessionId: ctx.sessionId };
      },
      async recover(sessionId, _seq, ctx) {
        if (!adopt) {
          await ctx.adoptWorker?.();
          return null;
        }
        const proc = (await ctx.adoptWorker?.({ persistent: true })) ?? null;
        return proc ? { sessionId } : null;
      },
      async steer() {
        return { ok: true };
      },
      async status() {
        return { state: "healthy" };
      },
      async stop() {},
    });
    const registry = new AdapterRegistry();
    registry.register("orphan", () => makeAdapter(true));
    const first = createSessionManager({
                                       db: new HubDatabase(file),
                                       events: new EventStore(dir),
                                       adapters: registry,
                                       workers: runner,
                                     });
    const rec = await first.create({ adapter: "orphan", project: dir, prompt: "x" });
    await first.shutdown({ keepWorkers: true });

    runner.alive.set(rec.id, idleProc());
    const secondRegistry = new AdapterRegistry();
    secondRegistry.register("orphan", () => makeAdapter(false));
    const second = createSessionManager({
                                        db: new HubDatabase(file),
                                        events: new EventStore(dir),
                                        adapters: secondRegistry,
                                        workers: runner,
                                      });
    try {
      const result = await second.recoverAll();
      expect(result.uncontrolled + result.recovered).toBeGreaterThanOrEqual(1);
      expect(runner.reaped).toContain(rec.id);
      const payload = (await second.tail(rec.id, 0)).find((e) => {
        const kind = (e.payload as { kind?: string }).kind;
        return kind === "session.recovered" || kind === "session.interrupted";
      })?.payload as { controllable?: boolean; kind?: string };
      if (payload?.kind === "session.recovered") expect(payload.controllable).toBe(false);
    } finally {
      await second.shutdown();
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });
});
