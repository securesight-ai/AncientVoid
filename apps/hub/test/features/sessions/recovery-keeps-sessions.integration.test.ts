/**
 * BUG-0499: Nach Neustart oder Absturz bleibt jede Session am Leben. Beendet wird nur, was nachweislich
 * veraltet ist — nicht alles, was der Wiederanlauf (noch) nicht übernommen hat.
 */
import { afterEach, describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { basicFeatures, type Adapter, type AdapterContext, type AdapterResume, type WorkerInfo, type WorkerProcess, type WorkerRunner } from "@ancientvoid/contracts";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { HubDatabase } from "../../../src/composition/db.ts";
import { createSessionManager } from "../../support/session-manager.ts";
import { hubApprovals } from "../../support/approvals-hub.ts";

const cleanup: (() => Promise<void>)[] = [];
afterEach(async () => { for (const dispose of cleanup.splice(0).reverse()) await dispose(); });

const resume: AdapterResume = { argv: ["test", "--resume", "{sessionId}"], ref: "native", hub: true, auto: true };
const proc: WorkerProcess = { onStdout() {}, onStderr() {}, onExit() {}, write() {}, kill: async () => {}, exited: async () => ({ code: null }) };
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function fixture() {
  const dir = await mkdtemp(join(tmpdir(), "av-recovery-keeps-"));
  const db = new HubDatabase(join(dir, "hub.db"));
  /** Wie tmux: ein Worker je Session, ein zweiter gleichen Namens wird abgelehnt. */
  const workers = new Map<string, WorkerInfo>();
  const contexts = new Map<string, AdapterContext>();
  const starts = new Map<string, number>();
  const adopted = new Set<string>();
  const recoverThrows = new Set<string>();
  const recoverDelay = new Map<string, number>();
  const runner: WorkerRunner = {
    kind: "test", isAvailable: async () => true,
    list: async () => [...workers.values()],
    async spawn(spec) {
      const id = spec.sessionId ?? spec.name;
      if (workers.has(id)) throw new Error("tmux spawn failed: duplicate session");
      workers.set(id, { name: id, fullName: `ancientvoid-${id}`, sessionId: id });
      return proc;
    },
    adopt: async (id) => (workers.has(id) ? proc : null),
    reapOrphans: async (keep) => {
      const gone = [...workers.values()].filter((w) => !keep.includes(w.sessionId!));
      for (const w of gone) workers.delete(w.sessionId!);
      return gone.map((w) => w.fullName);
    },
    killByName: async (name) => { for (const [id, w] of workers) if (w.fullName === name) workers.delete(id); },
  };
  const adapter: Adapter = {
    id: "keep-test", version: "1",
    capabilities: () => ({ reasoning: false, tools: false, cost: false, usage: false, steer: true, nativeDiscovery: "none", nativeResume: "none", features: basicFeatures({ followUp: true, interrupt: true }), resume }),
    async start(_spec, context) {
      contexts.set(context.sessionId, context);
      starts.set(context.sessionId, (starts.get(context.sessionId) ?? 0) + 1);
      context.emit({ type: "system", summary: "native id", payload: { nativeSessionId: `native-${context.sessionId}` } });
      await context.spawnWorker(["test-worker"], { persistent: true });
      return { sessionId: context.sessionId };
    },
    async recover(id, _seq, context) {
      contexts.set(id, context);
      await pause(recoverDelay.get(id) ?? 0);
      if (recoverThrows.has(id)) throw new Error("adopt failed");
      if (await context.adoptWorker?.({ persistent: true })) adopted.add(id);
      return { sessionId: id };
    },
    steer: async () => ({ ok: true }), status: async () => ({ state: "healthy" }), stop: async () => {},
  };
  const registry = new AdapterRegistry();
  registry.register(adapter.id, () => adapter);
  const manager = (recoveryWaitMs?: number) => {
    const m = createSessionManager({
      db, events: new EventStore(dir), adapters: registry, workers: runner,
      observability: { autoResumeInterrupted: true, ...(recoveryWaitMs ? { recoveryWaitMs } : {}) },
      toolPermissions: { approvals: hubApprovals(db).approvals, timeoutMs: 60_000 },
    });
    cleanup.push(() => m.shutdown({ keepWorkers: true }));
    return m;
  };
  cleanup.push(async () => { db.close(); await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); });
  const first = manager();
  const create = async () => (await first.create({ adapter: adapter.id, project: dir, prompt: "arbeit" })).id;
  const wait = async (check: () => boolean | Promise<boolean>, what: string) => {
    for (let i = 0; i < 300; i++) { if (await check()) return; await pause(10); }
    throw new Error(`timed out: ${what}`);
  };
  /** Der Hub ist weg, die Worker leben weiter. */
  const crash = () => first.shutdown({ keepWorkers: true });
  return { dir, db, first, manager, create, wait, crash, workers, contexts, starts, adopted, recoverThrows, recoverDelay, adapter: adapter.id };
}

describe("Wiederanlauf: laufende Sessions bleiben (BUG-0499)", () => {
  it("eine offene Freigabe in einer Workspace-Session behält ihren Agenten", async () => {
    const f = await fixture();
    const id = await f.create();
    f.contexts.get(id)!.emit({ type: "system", summary: "workspace", payload: { kind: "workspace.approval_required", manifestHash: "m" } });
    await f.first.requestToolPermission(id, { toolName: "Bash", input: { command: "ls" } });
    await f.wait(() => f.first.get(id)?.status === "waiting_approval", "waiting");
    await f.crash();

    const hub = f.manager();
    const result = await hub.recoverAll();

    expect(result.reaped).toEqual([]);
    expect(f.adopted.has(id)).toBe(true);
    expect(f.workers.has(id)).toBe(true);
    expect(hub.get(id)?.status).toBe("waiting_approval");
  });

  it("eine Session mit externem Hintergrundjob behält ihren Agenten", async () => {
    const f = await fixture();
    const id = await f.create();
    f.contexts.get(id)!.turn?.("idle");
    await f.wait(() => f.first.get(id)?.status === "idle", "idle");
    expect((await f.first.activity(id, { id: "job1", kind: "job", state: "running" })).ok).toBe(true);
    await f.crash();

    const hub = f.manager();
    const result = await hub.recoverAll();

    expect(result.reaped).toEqual([]);
    expect(f.adopted.has(id)).toBe(true);
    expect(f.workers.has(id)).toBe(true);
  });

  it("eine Session im Fehlerzustand behält ihren noch lebenden Agenten", async () => {
    const f = await fixture();
    const id = await f.create();
    await f.crash();
    f.db.prepare("UPDATE sessions SET status = 'error' WHERE id = ?").run(id);

    const result = await f.manager().recoverAll();

    expect(result.reaped).toEqual([]);
    expect(f.workers.has(id)).toBe(true);
  });

  it("ist der Agent weg, während eine Freigabe offen ist, wird die Session wiederaufgenommen", async () => {
    const f = await fixture();
    const id = await f.create();
    await f.first.requestToolPermission(id, { toolName: "Bash", input: { command: "ls" } });
    await f.wait(() => f.first.get(id)?.status === "waiting_approval", "waiting");
    await f.crash();
    f.workers.clear(); // Rechner-Neustart

    const hub = f.manager();
    await hub.recoverAll();

    await f.wait(() => f.starts.get(id) === 2 && f.workers.has(id), "wiederaufgenommen");
    expect(hub.get(id)?.status).not.toBe("waiting_approval");
  });

  it("scheitert die Übernahme eines laufenden Zugs, wird die Session wiederaufgenommen statt auf Fehler zu bleiben", async () => {
    const f = await fixture();
    const id = await f.create();
    await f.crash();
    f.recoverThrows.add(id);

    const hub = f.manager();
    await hub.recoverAll();

    await f.wait(() => f.starts.get(id) === 2 && f.workers.has(id), "wiederaufgenommen");
    expect(hub.get(id)?.status).not.toBe("error");
  });

  it("der wiederaufgenommene Agent übersteht den Räumschritt, auch wenn eine andere Session lange braucht", async () => {
    const f = await fixture();
    const tot = await f.create();
    const langsam = await f.create();
    await f.crash();
    f.workers.delete(tot);
    f.recoverDelay.set(langsam, 700); // länger als die 250 ms bis zur automatischen Wiederaufnahme

    const hub = f.manager();
    await hub.recoverAll();
    await f.wait(() => f.starts.get(tot) === 2, "wiederaufgenommen");
    await pause(100);

    expect(f.workers.has(tot)).toBe(true);
    expect(f.workers.has(langsam)).toBe(true);
  });

  it("eine Session, die nach dem Start entsteht, übersteht den nachgeholten Räumschritt", async () => {
    const f = await fixture();
    const langsam = await f.create();
    await f.crash();
    f.recoverDelay.set(langsam, 400);

    const hub = f.manager(50);
    expect((await hub.recoverAll()).pending).toBe(1);
    const neu = (await hub.create({ adapter: f.adapter, project: f.dir, prompt: "neu" })).id;
    await f.wait(() => f.adopted.has(langsam), "späte Übernahme");
    await pause(150);

    expect(f.workers.has(neu)).toBe(true);
  });

  it("veraltet bleibt veraltet: der Worker einer gestoppten und einer unbekannten Session wird beendet", async () => {
    const f = await fixture();
    const id = await f.create();
    await f.crash();
    f.db.prepare("UPDATE sessions SET status = 'stopped' WHERE id = ?").run(id);
    f.workers.set("geloescht", { name: "geloescht", fullName: "ancientvoid-geloescht", sessionId: "geloescht" });

    const result = await f.manager().recoverAll();

    expect(result.reaped.sort()).toEqual([`ancientvoid-${id}`, "ancientvoid-geloescht"].sort());
  });
});
