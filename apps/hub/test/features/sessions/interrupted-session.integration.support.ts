import { expect } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { basicFeatures, type Adapter, type AdapterContext, type AdapterResume, type SessionSummary, type WorkerProcess, type WorkerRunner } from "@ancientvoid/contracts";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { createSessionManager, buildSessionSummary } from "../../support/session-manager.ts";
import { hubApprovals } from "../../support/approvals-hub.ts";
import { HubDatabase } from "../../../src/composition/db.ts";

export const cleanup: (() => Promise<void>)[] = [];

export async function fixture(options: { persistent?: boolean; native?: boolean; resume?: AdapterResume; auto?: boolean; failResume?: boolean | string; stopGate?: Promise<void>; resumeGate?: Promise<void>; promptless?: boolean; withToolPermissions?: boolean } = {}) {
  const dir = await mkdtemp(join(tmpdir(), "av-interrupted-"));
  const db = new HubDatabase(join(dir, "hub.db"));
  const store = new EventStore(dir);
  let ctx!: AdapterContext;
  let exit!: (code: number | null) => void;
  let starts = 0;
  let kills = 0;
  let crashed = false;
  const digests: SessionSummary[] = [];
  const runner: WorkerRunner = {
    kind: "test", isAvailable: async () => true, list: async () => [], reapOrphans: async () => [], killByName: async () => {},
    async spawn() {
      const proc: WorkerProcess = {
        onStdout() {}, onStderr() {}, onExit(cb) { exit = cb; }, write() {}, kill: async () => { kills++; }, exited: async () => ({ code: null }),
      };
      return proc;
    },
  };
  const adapter: Adapter = {
    id: "interrupt-test", version: "1",
    capabilities: () => ({ reasoning: false, tools: false, cost: false, usage: false, steer: true, nativeDiscovery: "none", nativeResume: "none", features: basicFeatures({ followUp: true, interrupt: true }), ...(options.resume ? { resume: options.resume } : {}) }),
    async start(spec, context) {
      starts++;
      if (spec.args?.resumeSessionId && options.failResume) throw new Error(typeof options.failResume === "string" ? options.failResume : "resume failed");
      if (spec.args?.resumeSessionId) expect(spec.args.resumeSessionId).toBe("native-123");
      ctx = context;
      if (options.native !== false) ctx.emit({ type: "system", summary: "native id", payload: { nativeSessionId: "native-123" } });
      if (spec.args?.resumeSessionId && options.promptless) return { sessionId: ctx.sessionId };
      await ctx.spawnWorker(["test-worker"], options.persistent ? { persistent: true } : undefined);
      if (spec.args?.resumeSessionId) await options.resumeGate;
      return { sessionId: ctx.sessionId };
    },
    async recover(id, _seq, context) { ctx = context; await ctx.adoptWorker?.(); return { sessionId: id }; },
    steer: async () => ({ ok: true }), status: async () => ({ state: "down" }), stop: async () => { await options.stopGate; },
  };
  const registry = new AdapterRegistry();
  registry.register(adapter.id, () => adapter);
  const manager = createSessionManager({
                                       db: db,
                                       events: store,
                                       adapters: registry,
                                       workers: runner,
                                       heartbeatIntervalMs: 60_000,
                                       dailyCapUsd: null,
                                       reportingSinks: [async summary => { digests.push(summary); }],
                                       sessionSummary: buildSessionSummary,
                                       observability: { autoResumeInterrupted: options.auto ?? false },
                                       toolPermissions: options.withToolPermissions ? { approvals: hubApprovals(db).approvals, timeoutMs: 60_000 } : undefined,
                                     });
  cleanup.push(async () => { await manager.shutdown({ keepWorkers: crashed }); db.close(); await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); });
  const record = await manager.create({ adapter: adapter.id, project: dir, prompt: "work" });
  const events = () => manager.tail(record.id, 0);
  const wait = async (check: () => Promise<boolean>) => {
    for (let i = 0; i < 200; i++) { if (await check()) return; await new Promise((r) => setTimeout(r, 10)); }
    throw new Error("lifecycle condition was not recorded");
  };
  const interrupt = async () => { exit(null); await wait(async () => (await events()).some(e => e.payload.kind === "session.turn_end")); };
  const crash = async () => { crashed = true; await manager.shutdown({ keepWorkers: true }); };
  return { crash, kills: () => kills, exitCallback: () => exit, dir, db, store, registry, runner, manager, record, events, wait, interrupt, digests, exit: (code: number | null) => exit(code), context: () => ctx, emit: (error = false) => ctx.emit(error ? { type: "error", summary: "agent failed", payload: {} } : { type: "system", summary: "provider failed", payload: { kind: "provider.error" } }), starts: () => starts };
}

export const resume: AdapterResume = { argv: ["test", "--resume", "{sessionId}"], ref: "native", hub: true, auto: true };
