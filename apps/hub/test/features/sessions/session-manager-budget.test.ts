import { basicFeatures } from "@ancientvoid/contracts";
import { describe, expect, it, beforeAll, afterAll } from "vitest";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { HubDatabase } from "../../../src/composition/db.ts";
import { WorktreeManager } from "../../../src/features/workspace/infrastructure/worktree.ts";
import { ProcessRunner } from "@ancientvoid/workers";
import { createAdapter as createDummy } from "@ancientvoid/adapter-dummy";
import { createSessionManager } from "../../../../../apps/hub/test/support/session-manager.ts";
import { execFileAsync, waitFor } from "./session-manager.support.ts";
import { defaultWorkspaceIo } from "../../../src/features/workspace/index.ts";

const io = defaultWorkspaceIo();

describe("SessionManager — Epic-Läufe, Budget, Fail-closed", () => {
  let dir: string;

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "ancientvoid-sm-"));
  });
  afterAll(async () => {
    await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });

  it("EPIC-P14 T14.1: archive removes a clean worktree, keeps one with work, and a later prompt brings it back", async () => {
    const repoDir = await mkdtemp(join(tmpdir(), "ancientvoid-sm-arch-"));
    const worktreesOut = await mkdtemp(join(tmpdir(), "ancientvoid-sm-archout-"));
    await execFileAsync("git", ["-C", repoDir, "init", "-q", "-b", "main"]);
    await execFileAsync("git", ["-C", repoDir, "config", "user.email", "t@ancientvoid.local"]);
    await execFileAsync("git", ["-C", repoDir, "config", "user.name", "ancientvoid test"]);
    await writeFile(join(repoDir, "a.txt"), "hi\n");
    await execFileAsync("git", ["-C", repoDir, "add", "a.txt"]);
    await execFileAsync("git", ["-C", repoDir, "commit", "-q", "-m", "initial"]);

    const db = new HubDatabase(":memory:");
    const registry = new AdapterRegistry();
    const workdirs: string[] = [];
    registry.register("wt-arch", () => ({
      id: "wt-arch",
      version: "0.0.1",
      capabilities: () => ({ reasoning: false, tools: false, cost: false, steer: true, usage: false, nativeDiscovery: "none", nativeResume: "none", features: basicFeatures({ followUp: true, interrupt: true }) }),
      async start(_spec, ctx) {
        workdirs.push(ctx.workdir);
        setTimeout(() => ctx.turn?.("idle"), 30); // the turn ends after start() returned
        return { sessionId: ctx.sessionId };
      },
      async steer(_handle, _input, ctx) {
        workdirs.push(ctx.workdir);
        return { ok: true };
      },
      async status() {
        return { state: "healthy" as const };
      },
      async stop() {},
    }));
    const worktrees = new WorktreeManager(worktreesOut, io);
    const manager = createSessionManager({
                                         db: db,
                                         events: new EventStore(dir),
                                         adapters: registry,
                                         workers: new ProcessRunner(),
                                         workplace: worktrees,
                                       });
    const idle = async (id: string) => waitFor(async () => manager.get(id)?.status === "idle");
    try {
      // Clean worktree, session idle between turns: archiving frees the disk.
      const clean = await manager.create({ adapter: "wt-arch", project: repoDir });
      await idle(clean.id);
      const cleanPath = worktrees.pathFor(clean.id);
      expect(existsSync(cleanPath)).toBe(true);
      expect((await manager.archive(clean.id, true)).archived).toBe(true);
      expect(existsSync(cleanPath)).toBe(false);
      // Un-archive and continue: the worktree is back under the same path.
      await manager.archive(clean.id, false);
      expect((await manager.steer(clean.id, { kind: "prompt", text: "weiter" })).ok).toBe(true);
      expect(existsSync(cleanPath)).toBe(true);
      expect(workdirs.at(-1)).toBe(cleanPath);

      // Uncommitted work: worktree and branch stay, the session says so.
      const dirty = await manager.create({ adapter: "wt-arch", project: repoDir });
      await idle(dirty.id);
      const dirtyPath = worktrees.pathFor(dirty.id);
      await writeFile(join(dirtyPath, "index.html"), "<h1>Arbeit</h1>\n");
      await manager.archive(dirty.id, true);
      expect(existsSync(join(dirtyPath, "index.html"))).toBe(true);
      const kept = (await manager.tail(dirty.id, 0)).find((e) => (e.payload as { kind?: string }).kind === "session.worktree_kept");
      expect(kept?.payload).toMatchObject({ path: dirtyPath, branch: `ancientvoid/${dirty.id}`, reason: "work" });

      // A commit on the session branch counts as work, too.
      const committed = await manager.create({ adapter: "wt-arch", project: repoDir });
      await idle(committed.id);
      const committedPath = worktrees.pathFor(committed.id);
      await writeFile(join(committedPath, "b.txt"), "b\n");
      await execFileAsync("git", ["-C", committedPath, "add", "b.txt"]);
      await execFileAsync("git", ["-C", committedPath, "-c", "user.email=t@ancientvoid.local", "-c", "user.name=t", "commit", "-q", "-m", "agent"]);
      await manager.archive(committed.id, true);
      expect(existsSync(join(committedPath, "b.txt"))).toBe(true);

      // Archiving never touches a worktree while a turn is running.
      const running = await manager.create({ adapter: "wt-arch", project: repoDir });
      await idle(running.id);
      const runningPath = worktrees.pathFor(running.id);
      (manager as unknown as { live: Map<string, { record: { status: string } }> }).live.get(running.id)!.record.status = "working";
      await manager.archive(running.id, true);
      expect(existsSync(runningPath)).toBe(true);

      // BUG-0246: endgültiges Löschen entriegelt und entfernt auch gesperrte Worktrees.
      await manager.stop(dirty.id);
      await execFileAsync("git", ["-C", repoDir, "worktree", "lock", dirtyPath]);
      expect((await manager.delete(dirty.id)).ok).toBe(true);
      expect(existsSync(dirtyPath)).toBe(false);
      expect(manager.get(dirty.id)).toBeUndefined();
    } finally {
      await manager.shutdown().catch(() => undefined);
      await rm(repoDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
      await rm(worktreesOut, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });

  it("EPIC-P14 T14.1: archive keeps the worktree of a session whose long-lived worker has it as cwd", async () => {
    const repoDir = await mkdtemp(join(tmpdir(), "ancientvoid-sm-arch2-"));
    const worktreesOut = await mkdtemp(join(tmpdir(), "ancientvoid-sm-arch2out-"));
    await execFileAsync("git", ["-C", repoDir, "init", "-q", "-b", "main"]);
    await execFileAsync("git", ["-C", repoDir, "config", "user.email", "t@ancientvoid.local"]);
    await execFileAsync("git", ["-C", repoDir, "config", "user.name", "ancientvoid test"]);
    await writeFile(join(repoDir, "a.txt"), "hi\n");
    await execFileAsync("git", ["-C", repoDir, "add", "a.txt"]);
    await execFileAsync("git", ["-C", repoDir, "commit", "-q", "-m", "initial"]);

    const registry = new AdapterRegistry();
    registry.register("wt-persist", () => ({
      id: "wt-persist",
      version: "0.0.1",
      capabilities: () => ({ reasoning: false, tools: false, cost: false, steer: true, usage: false, nativeDiscovery: "none", nativeResume: "none", features: basicFeatures({ followUp: true, interrupt: true }) }),
      async start(_spec, ctx) {
        await ctx.spawnWorker(["sleep", "30"], { persistent: true });
        ctx.turn?.("working");
        setTimeout(() => ctx.turn?.("idle"), 30);
        return { sessionId: ctx.sessionId };
      },
      async steer() {
        return { ok: true };
      },
      async status() {
        return { state: "healthy" as const };
      },
      async stop() {},
    }));
    const worktrees = new WorktreeManager(worktreesOut, io);
    const manager = createSessionManager({
                                         db: new HubDatabase(":memory:"),
                                         events: new EventStore(dir),
                                         adapters: registry,
                                         workers: new ProcessRunner(),
                                         workplace: worktrees,
                                       });
    try {
      const created = await manager.create({ adapter: "wt-persist", project: repoDir });
      await waitFor(async () => manager.get(created.id)?.status === "idle");
      await manager.archive(created.id, true);
      expect(existsSync(worktrees.pathFor(created.id))).toBe(true);
      const kept = (await manager.tail(created.id, 0)).find((e) => (e.payload as { kind?: string }).kind === "session.worktree_kept");
      expect(kept?.payload).toMatchObject({ reason: "worker" });
    } finally {
      await manager.shutdown().catch(() => undefined);
      await rm(repoDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
      await rm(worktreesOut, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });
  it("T2.1: a non-git project honestly falls back — no isolation, no crash, event says why", async () => {
    const db = new HubDatabase(":memory:");
    const store = new EventStore(dir);
    const registry = new AdapterRegistry();
    registry.register("dummy", createDummy, { eventsPerSecond: 5, autoStopAfterEvents: 1 });
    const worktreesOut = await mkdtemp(join(tmpdir(), "ancientvoid-sm-wtout-nongit-"));
    const worktrees = new WorktreeManager(worktreesOut, io);
    const manager = createSessionManager({
                                         db: db,
                                         events: store,
                                         adapters: registry,
                                         workers: new ProcessRunner(),
                                         workplace: worktrees,
                                       });
    try {
      const record = await manager.create({ adapter: "dummy", project: dir }); // `dir` is not a git repo
      expect(manager.get(record.id)!.worktreeSha).toBeNull();
      const events = await manager.tail(record.id, 0);
      const kinds = events.map((e) => (e.payload as { kind?: string }).kind);
      expect(kinds).toContain("session.no_worktree_isolation");
    } finally {
      await manager.shutdown();
      await rm(worktreesOut, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });

  // T2.7 (EPIC-P2 §3 BudgetState): a controllable costUsd-bearing adapter,
  // same reasoning as the ADR-0003/0006 tests above — the dummy adapter
  // has no cost capability. `steer(prompt)` emits whatever amount the
  // prompt text parses to as a number, letting each test drive the
  // session's costUsd to an exact figure.
  function registerBudgetAdapter(registry: AdapterRegistry) {
    registry.register("budget-test", () => ({
      id: "budget-test",
      version: "0.0.1",
      capabilities: () => ({ reasoning: false, tools: false, cost: true, steer: true, usage: false, nativeDiscovery: "none", nativeResume: "none", features: basicFeatures({ followUp: true, interrupt: true }) }),
      async start(_spec, ctx) {
        return { sessionId: ctx.sessionId };
      },
      async steer(_handle, input, ctx) {
        if (input.kind === "prompt") ctx.emit({ type: "system", summary: "spend", payload: {}, costUsd: Number(input.text) });
        return { ok: true };
      },
      async status() {
        return { state: "healthy" as const };
      },
      async stop() {},
    }));
  }

  it("T2.7: warns once at 80% of budget, never re-fires on later events", async () => {
    const db = new HubDatabase(":memory:");
    const store = new EventStore(dir);
    const registry = new AdapterRegistry();
    registerBudgetAdapter(registry);
    const manager = createSessionManager({ db: db, events: store, adapters: registry, workers: new ProcessRunner() });
    try {
      const record = await manager.create({ adapter: "budget-test", project: dir, budgetUsd: 1.0 });
      await manager.steer(record.id, { kind: "prompt", text: "0.85" }); // crosses 80%
      await waitFor(async () => (await manager.tail(record.id, 0)).some((e) => (e.payload as { kind?: string }).kind === "session.budget_warning"));
      await manager.steer(record.id, { kind: "prompt", text: "0.01" }); // another cost-bearing event, still under 100%
      await waitFor(async () => manager.get(record.id)!.costUsd >= 0.86);
      const events = await manager.tail(record.id, 0);
      const warnings = events.filter((e) => (e.payload as { kind?: string }).kind === "session.budget_warning");
      expect(warnings).toHaveLength(1); // fired once, not again on the second event
      expect(manager.get(record.id)!.status).toBe("working"); // not parked yet
    } finally {
      await manager.shutdown();
    }
  });

  it("T2.7: auto-parks at 100% of budget, fail-closed — records why via parkReason", async () => {
    const db = new HubDatabase(":memory:");
    const store = new EventStore(dir);
    const registry = new AdapterRegistry();
    registerBudgetAdapter(registry);
    const manager = createSessionManager({ db: db, events: store, adapters: registry, workers: new ProcessRunner() });
    try {
      const record = await manager.create({ adapter: "budget-test", project: dir, budgetUsd: 1.0 });
      await manager.steer(record.id, { kind: "prompt", text: "1.0" });
      // ctx.emit() is fire-and-forget (documented SessionManager behavior) —
      // the cost event, and the budget check it triggers, can still be
      // in flight after steer() itself resolves. Poll instead of asserting
      // immediately after the await, same reasoning as this file's other
      // adapter-driven async tests.
      await waitFor(async () => manager.get(record.id)!.status === "parked");
      const after = manager.get(record.id)!;
      expect(after.status).toBe("parked");
      expect(after.parkReason).toBe("budget");
      const events = await manager.tail(record.id, 0);
      expect(events.some((e) => (e.payload as { kind?: string }).kind === "session.budget_exceeded")).toBe(true);
    } finally {
      await manager.shutdown();
    }
  });

  it("T2.7: budget top-up resumes a session parked FOR BUDGET, but never one parked manually", async () => {
    const db = new HubDatabase(":memory:");
    const store = new EventStore(dir);
    const registry = new AdapterRegistry();
    registerBudgetAdapter(registry);
    const manager = createSessionManager({ db: db, events: store, adapters: registry, workers: new ProcessRunner() });
    try {
      const budgetParked = await manager.create({ adapter: "budget-test", project: dir, budgetUsd: 1.0 });
      await manager.steer(budgetParked.id, { kind: "prompt", text: "1.0" });
      await waitFor(async () => manager.get(budgetParked.id)!.status === "parked");

      const topUp = await manager.applyBudgetTopUp(budgetParked.id, 5.0);
      expect(topUp.ok).toBe(true);
      const resumed = manager.get(budgetParked.id)!;
      expect(resumed.status).toBe("working");
      expect(resumed.parkReason).toBeNull();
      expect(resumed.budgetUsd).toBe(5.0);

      const manuallyParked = await manager.create({ adapter: "budget-test", project: dir, budgetUsd: 1.0 });
      await manager.park(manuallyParked.id);
      expect(manager.get(manuallyParked.id)!.parkReason).toBe("manual");
      await manager.applyBudgetTopUp(manuallyParked.id, 5.0);
      // still parked — a manual park is never auto-resumed by a top-up
      expect(manager.get(manuallyParked.id)!.status).toBe("parked");
      expect(manager.get(manuallyParked.id)!.parkReason).toBe("manual");
    } finally {
      await manager.shutdown();
    }
  });

  it("T2.7: a hub-wide daily cap parks every live session, not just the one that crossed it", async () => {
    const db = new HubDatabase(":memory:");
    const store = new EventStore(dir);
    const registry = new AdapterRegistry();
    registerBudgetAdapter(registry);
    const manager = createSessionManager({
                                         db: db,
                                         events: store,
                                         adapters: registry,
                                         workers: new ProcessRunner(),
                                         dailyCapUsd: 1.0,
                                       });
    try {
      const a = await manager.create({ adapter: "budget-test", project: dir });
      const b = await manager.create({ adapter: "budget-test", project: dir });
      await manager.steer(a.id, { kind: "prompt", text: "1.0" }); // a alone crosses the hub-wide 1.0 daily cap
      // checkDailyCap parks one session after the other — wait for both.
      await waitFor(async () => manager.get(a.id)!.status === "parked" && manager.get(b.id)!.status === "parked");
      expect(manager.get(a.id)!.status).toBe("parked");
      expect(manager.get(a.id)!.parkReason).toBe("daily_cap");
      expect(manager.get(b.id)!.status).toBe("parked"); // b never spent anything, still parked
      expect(manager.get(b.id)!.parkReason).toBe("daily_cap");
    } finally {
      await manager.shutdown();
    }
  });

  it("T2.7 fail-closed regression: a budget park real-signals a free-running adapter to stop, not just the hub's own status label", async () => {
    // Real bug found live-testing T2.7 (see parkFor()'s own doc comment):
    // an adapter with an internal generator loop (a real CLI process
    // still streaming, or adapter-dummy's own setInterval) kept right on
    // running and right on costing money after a budget park, because
    // nothing ever told IT to stop — only the hub's own status label
    // changed. This adapter free-runs a costUsd-emitting timer exactly
    // like that, and only stops when its own steer(park) is actually
    // called.
    const db = new HubDatabase(":memory:");
    const store = new EventStore(dir);
    const registry = new AdapterRegistry();
    let paused = false;
    registry.register("free-running-budget-test", () => ({
      id: "free-running-budget-test",
      version: "0.0.1",
      capabilities: () => ({ reasoning: false, tools: false, cost: true, steer: true, usage: false, nativeDiscovery: "none", nativeResume: "none", features: basicFeatures({ followUp: true, interrupt: true }) }),
      async start(_spec, ctx) {
        const timer = setInterval(() => {
          if (!paused) ctx.emit({ type: "system", summary: "tick", payload: {}, costUsd: 0.5 });
        }, 30);
        ctx.signal.addEventListener("abort", () => clearInterval(timer));
        return { sessionId: ctx.sessionId };
      },
      async steer(_handle, input) {
        if (input.kind === "park") paused = true;
        if (input.kind === "resume") paused = false;
        return { ok: true };
      },
      async status() {
        return { state: "healthy" as const };
      },
      async stop() {},
    }));
    const manager = createSessionManager({ db: db, events: store, adapters: registry, workers: new ProcessRunner() });
    try {
      const record = await manager.create({ adapter: "free-running-budget-test", project: dir, budgetUsd: 1.0 });
      await waitFor(async () => manager.get(record.id)!.status === "parked");
      const costAtPark = manager.get(record.id)!.costUsd;
      await new Promise((r) => setTimeout(r, 200)); // several more timer ticks would have fired by now
      expect(manager.get(record.id)!.costUsd).toBe(costAtPark); // real proof the adapter actually stopped, not just relabeled
      expect(paused).toBe(true);

      await manager.applyBudgetTopUp(record.id, 5.0);
      expect(paused).toBe(false); // resume signal really reached the adapter too
    } finally {
      await manager.shutdown();
    }
  });
});
