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
import { createSessionManager } from "../../../../../apps/hub/test/support/session-manager.ts";
import { execFileAsync, waitFor } from "./session-manager.support.ts";
import { createNodeWorkspaceIo } from "../../../src/features/workspace/index.ts";
import { createUsageSnapshotFile } from "../../../src/features/sessions/infrastructure/usage-snapshot-file.ts";

const io = createNodeWorkspaceIo(process.env);

describe("SessionManager — Lebenszyklus, Zustellung, Wiederaufnahme", () => {
  let dir: string;

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "ancientvoid-sm-"));
  });
  afterAll(async () => {
    await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });

  it("ADR-0006: accumulates tokensEst across events, same summed-not-overwritten pattern as costUsd", async () => {
    const db = new HubDatabase(":memory:");
    const store = new EventStore(dir);
    const registry = new AdapterRegistry();
    registry.register("tokens-test", () => ({
      id: "tokens-test",
      version: "0.0.1",
      capabilities: () => ({ reasoning: false, tools: false, cost: true, steer: true, usage: false, nativeDiscovery: "none", nativeResume: "none", features: basicFeatures({ followUp: true, interrupt: true }) }),
      async start(_spec, ctx) {
        ctx.emit({ type: "system", summary: "turn 1", payload: {}, tokensEst: 10 });
        return { sessionId: ctx.sessionId };
      },
      async steer(handle, input, ctx) {
        if (input.kind === "prompt") ctx.emit({ type: "system", summary: "turn 2", payload: {}, tokensEst: 25 });
        return { ok: true };
      },
      async status() {
        return { state: "healthy" as const };
      },
      async stop() {},
    }));
    const manager = createSessionManager({ db: db, events: store, adapters: registry, workers: new ProcessRunner() });
    try {
      const record = await manager.create({ adapter: "tokens-test", project: dir });
      await waitFor(async () => (await manager.tail(record.id, 0)).some((e) => e.tokensEst === 10));
      await manager.steer(record.id, { kind: "prompt", text: "go" });
      await waitFor(async () => (await manager.tail(record.id, 0)).some((e) => e.tokensEst === 25));

      const after = manager.get(record.id)!;
      expect(after.tokensEst).toBe(35); // 10 + 25, summed not overwritten
    } finally {
      await manager.shutdown();
    }
  });

  it("ADR-0004: getAdapterUsage is account-level (per adapter id, never summed, never on SessionRecord)", async () => {
    const db = new HubDatabase(":memory:");
    const store = new EventStore(dir);
    const registry = new AdapterRegistry();
    const quota1 = { windows: [{ id: "five_hour", utilization: 0.2, resetsAt: "2026-09-15T20:00:00.000Z" }] };
    const quota2 = { windows: [{ id: "five_hour", utilization: 0.5, resetsAt: "2026-09-15T20:00:00.000Z" }] };
    registry.register("usage-test", () => ({
      id: "usage-test",
      version: "0.0.1",
      capabilities: () => ({ reasoning: false, tools: false, cost: false, steer: true, usage: true, nativeDiscovery: "none", nativeResume: "none", features: basicFeatures({ followUp: true, interrupt: true }) }),
      async start(_spec, ctx) {
        ctx.emit({ type: "system", summary: "quota update", payload: {}, usageQuota: quota1 });
        return { sessionId: ctx.sessionId };
      },
      async steer(_handle, _input, ctx) {
        ctx.emit({ type: "system", summary: "quota update", payload: {}, usageQuota: quota2 });
        return { ok: true };
      },
      async status() {
        return { state: "healthy" as const };
      },
      async stop() {},
    }));
    const manager = createSessionManager({ db: db, events: store, adapters: registry, workers: new ProcessRunner() });
    try {
      expect(manager.getAdapterUsage("usage-test")).toBeNull(); // no observation yet -> null, never 0

      const record = await manager.create({ adapter: "usage-test", project: dir });
      await waitFor(async () => manager.getAdapterUsage("usage-test") !== null);
      expect(manager.getAdapterUsage("usage-test")!.quota).toEqual(quota1);
      // Not a per-session field on SessionRecord — the snapshot lives only
      // in the adapter-keyed cache.
      expect((manager.get(record.id) as unknown as { usageQuota?: unknown }).usageQuota).toBeUndefined();

      // A later observation on the SAME account (same adapter id) replaces
      // the snapshot — it neither sums nor averages with the earlier one.
      await manager.steer(record.id, { kind: "prompt", text: "go" });
      await waitFor(async () => manager.getAdapterUsage("usage-test")!.quota.windows[0]!.utilization === 0.5);
      expect(manager.getAdapterUsage("usage-test")!.quota).toEqual(quota2);
    } finally {
      await manager.shutdown();
    }
  });

  it("AC-P95-10: der letzte Kontingentstand überlebt einen Hub-Neustart, mit seinem alten Zeitpunkt", async () => {
    const snapshotPath = join(dir, "usage-snapshots.json");
    const quota = { windows: [{ id: "five_hour", utilization: 0.4, resetsAt: "2026-09-15T20:00:00.000Z" }] };
    const registry = new AdapterRegistry();
    registry.register("usage-restart", () => ({
      id: "usage-restart",
      version: "0.0.1",
      capabilities: () => ({ reasoning: false, tools: false, cost: false, steer: false, usage: true, nativeDiscovery: "none", nativeResume: "none", features: basicFeatures({ followUp: false, interrupt: false }) }),
      async start(_spec, ctx) {
        ctx.emit({ type: "system", summary: "quota update", payload: {}, usageQuota: quota });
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
    const first = createSessionManager({ db: new HubDatabase(":memory:"), events: new EventStore(dir), adapters: registry, workers: new ProcessRunner(), usageSnapshots: createUsageSnapshotFile(snapshotPath) });
    let observedAt: string;
    try {
      await first.create({ adapter: "usage-restart", project: dir });
      await waitFor(async () => first.getAdapterUsage("usage-restart") !== null);
      observedAt = first.getAdapterUsage("usage-restart")!.observedAt;
    } finally {
      await first.shutdown();
    }
    // Neuer Hub-Lauf: leere Laufzeit, aber dieselbe Datei.
    const second = createSessionManager({ db: new HubDatabase(":memory:"), events: new EventStore(dir), adapters: registry, workers: new ProcessRunner(), usageSnapshots: createUsageSnapshotFile(snapshotPath) });
    try {
      expect(second.getAdapterUsage("usage-restart")).toEqual({ quota, observedAt });
    } finally {
      await second.shutdown();
    }
  });

  it("AC-P95-10: eine kaputte Stand-Datei kostet nur die Anzeige", async () => {
    const snapshotPath = join(dir, "usage-kaputt.json");
    await writeFile(snapshotPath, "{nicht json");
    const meldungen: string[] = [];
    expect(createUsageSnapshotFile(snapshotPath, (m) => meldungen.push(m)).load().size).toBe(0);
    expect(meldungen).toHaveLength(1);
  });

  it("T1.9/AC-P1-5: heartbeat detects a down adapter (status=interrupted, visible adapter.down event)", async () => {
    const db = new HubDatabase(":memory:");
    const store = new EventStore(dir);
    const registry = new AdapterRegistry();
    let healthy = true;
    registry.register("heartbeat-test", () => ({
      id: "heartbeat-test",
      version: "0.0.1",
      capabilities: () => ({ reasoning: false, tools: false, cost: false, steer: false, usage: false, nativeDiscovery: "none", nativeResume: "none", features: basicFeatures({ followUp: false, interrupt: false }) }),
      async start(_spec, ctx) {
        return { sessionId: ctx.sessionId };
      },
      async steer() {
        return { ok: true };
      },
      async status() {
        return healthy ? { state: "healthy" as const } : { state: "down" as const, detail: "simulated crash" };
      },
      async stop() {},
    }));
    // A real-scale interval — the test drives runHeartbeat() directly
    // instead of waiting out 30s.
    const manager = createSessionManager({
                                         db: db,
                                         events: store,
                                         adapters: registry,
                                         workers: new ProcessRunner(),
                                         heartbeatIntervalMs: 3_600_000,
                                       });
    try {
      const record = await manager.create({ adapter: "heartbeat-test", project: dir });
      await manager.runHeartbeat();
      expect(manager.get(record.id)!.status).toBe("working"); // healthy — untouched

      healthy = false;
      await manager.runHeartbeat();

      const after = manager.get(record.id)!;
      expect(after.status).toBe("interrupted");
      const events = await manager.tail(record.id, 0);
      const downEvent = events.find((e) => (e.payload as { kind?: string }).kind === "adapter.down");
      expect(downEvent).toBeDefined();
      expect((downEvent!.payload as { detail?: string }).detail).toBe("simulated crash");

      // Once terminal, later ticks must not re-fire (no duplicate events,
      // no illegal transition out of "error").
      await manager.runHeartbeat();
      const eventsAfter2 = await manager.tail(record.id, 0);
      expect(eventsAfter2.filter((e) => (e.payload as { kind?: string }).kind === "adapter.down")).toHaveLength(1);
    } finally {
      await manager.shutdown();
    }
  });

  it("T2.1: a git-repo project gets real worktree isolation — commits land off the main checkout, cleaned up on stop", async () => {
    const repoDir = await mkdtemp(join(tmpdir(), "ancientvoid-sm-wtrepo-"));
    const worktreesOut = await mkdtemp(join(tmpdir(), "ancientvoid-sm-wtout-"));
    await execFileAsync("git", ["-C", repoDir, "init", "-q", "-b", "main"]);
    await execFileAsync("git", ["-C", repoDir, "config", "user.email", "t@ancientvoid.local"]);
    await execFileAsync("git", ["-C", repoDir, "config", "user.name", "ancientvoid test"]);
    await writeFile(join(repoDir, "a.txt"), "hi\n");
    await execFileAsync("git", ["-C", repoDir, "add", "a.txt"]);
    await execFileAsync("git", ["-C", repoDir, "commit", "-q", "-m", "initial"]);
    const { stdout: headSha } = await execFileAsync("git", ["-C", repoDir, "rev-parse", "HEAD"]);

    const db = new HubDatabase(":memory:");
    const store = new EventStore(dir);
    const registry = new AdapterRegistry();
    let seenWorkdir = "";
    registry.register("wt-test", () => ({
      id: "wt-test",
      version: "0.0.1",
      capabilities: () => ({ reasoning: false, tools: false, cost: false, steer: false, usage: false, nativeDiscovery: "none", nativeResume: "none", features: basicFeatures({ followUp: false, interrupt: false }) }),
      async start(_spec, ctx) {
        seenWorkdir = ctx.workdir;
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
                                         db: db,
                                         events: store,
                                         adapters: registry,
                                         workers: new ProcessRunner(),
                                         workplace: worktrees,
                                       });
    try {
      const record = await manager.create({ adapter: "wt-test", project: repoDir });
      const wtPath = worktrees.pathFor(record.id);
      expect(seenWorkdir).toBe(wtPath); // adapter really saw the worktree, not repoDir
      expect(existsSync(wtPath)).toBe(true);
      expect(manager.get(record.id)!.worktreeSha).toBe(headSha.trim());

      const events = await manager.tail(record.id, 0);
      const kinds = events.map((e) => (e.payload as { kind?: string }).kind);
      expect(kinds).not.toContain("session.no_worktree_isolation");

      await manager.stop(record.id);
      expect(existsSync(wtPath)).toBe(false); // real cleanup, not just marked stopped
    } finally {
      await manager.shutdown();
      await rm(repoDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
      await rm(worktreesOut, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });

  it("ADR-0041: die Übernahme der Originalsession läuft im Projekt, die Kopie im Worktree", async () => {
    const repoDir = await mkdtemp(join(tmpdir(), "ancientvoid-sm-adoptrepo-"));
    const worktreesOut = await mkdtemp(join(tmpdir(), "ancientvoid-sm-adoptout-"));
    await execFileAsync("git", ["-C", repoDir, "init", "-q", "-b", "main"]);
    await execFileAsync("git", ["-C", repoDir, "config", "user.email", "t@ancientvoid.local"]);
    await execFileAsync("git", ["-C", repoDir, "config", "user.name", "ancientvoid test"]);
    await writeFile(join(repoDir, "a.txt"), "hi\n");
    await execFileAsync("git", ["-C", repoDir, "add", "a.txt"]);
    await execFileAsync("git", ["-C", repoDir, "commit", "-q", "-m", "initial"]);
    const db = new HubDatabase(":memory:");
    const store = new EventStore(dir);
    const registry = new AdapterRegistry();
    const seen: string[] = [];
    registry.register("adopt-test", () => ({
      id: "adopt-test",
      version: "0.0.1",
      capabilities: () => ({ reasoning: false, tools: false, cost: false, steer: false, usage: false, nativeDiscovery: "none", nativeResume: "none", features: basicFeatures({ followUp: false, interrupt: false }) }),
      async start(_spec, ctx) {
        seen.push(ctx.workdir);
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
                                         db: db,
                                         events: store,
                                         adapters: registry,
                                         workers: new ProcessRunner(),
                                         workplace: worktrees,
                                       });
    try {
      const inPlace = await manager.create({ adapter: "adopt-test", project: repoDir, adoptNativeSessionId: "native-1" });
      const copy = await manager.create({ adapter: "adopt-test", project: repoDir, adoptNativeSessionId: "native-2", adoptFork: true });
      expect(seen[0]).toBe(repoDir);
      expect(seen[1]).toBe(worktrees.pathFor(copy.id));
      expect(inPlace.worktreeSha).toBeNull();
    } finally {
      await manager.shutdown();
      await rm(repoDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
      await rm(worktreesOut, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });

  it("BUG-0027: stop keeps a worktree that holds work, and Weiter continues in it", async () => {
    const repoDir = await mkdtemp(join(tmpdir(), "ancientvoid-sm-keep-"));
    const worktreesOut = await mkdtemp(join(tmpdir(), "ancientvoid-sm-keepout-"));
    await execFileAsync("git", ["-C", repoDir, "init", "-q", "-b", "main"]);
    await execFileAsync("git", ["-C", repoDir, "config", "user.email", "t@ancientvoid.local"]);
    await execFileAsync("git", ["-C", repoDir, "config", "user.name", "ancientvoid test"]);
    await writeFile(join(repoDir, "a.txt"), "hi\n");
    await execFileAsync("git", ["-C", repoDir, "add", "a.txt"]);
    await execFileAsync("git", ["-C", repoDir, "commit", "-q", "-m", "initial"]);

    const db = new HubDatabase(":memory:");
    const registry = new AdapterRegistry();
    const workdirs: string[] = [];
    registry.register("wt-keep", () => ({
      id: "wt-keep",
      version: "0.0.1",
      capabilities: () => ({ reasoning: false, tools: false, cost: false, steer: true, usage: false, nativeDiscovery: "none", nativeResume: "none", features: basicFeatures({ followUp: true, interrupt: true }) }),
      async start(_spec, ctx) {
        workdirs.push(ctx.workdir);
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
                                         db: db,
                                         events: new EventStore(dir),
                                         adapters: registry,
                                         workers: new ProcessRunner(),
                                         workplace: worktrees,
                                       });
    try {
      // Uncommitted work (what an agent leaves behind).
      const dirty = await manager.create({ adapter: "wt-keep", project: repoDir });
      const dirtyPath = worktrees.pathFor(dirty.id);
      await writeFile(join(dirtyPath, "index.html"), "<h1>Tetris</h1>\n");
      await manager.stop(dirty.id);
      expect(existsSync(join(dirtyPath, "index.html"))).toBe(true);
      const kept = (await manager.tail(dirty.id, 0)).find((e) => (e.payload as { kind?: string }).kind === "session.worktree_kept");
      expect(kept?.payload).toMatchObject({ path: dirtyPath, branch: `ancientvoid/${dirty.id}` });
      expect((await manager.steer(dirty.id, { kind: "prompt", text: "weiter" })).ok).toBe(true);
      expect(workdirs.at(-1)).toBe(dirtyPath);
      expect(existsSync(join(dirtyPath, "index.html"))).toBe(true);

      // A commit on the session branch counts as work, too.
      const committed = await manager.create({ adapter: "wt-keep", project: repoDir });
      const committedPath = worktrees.pathFor(committed.id);
      await writeFile(join(committedPath, "b.txt"), "b\n");
      await execFileAsync("git", ["-C", committedPath, "add", "b.txt"]);
      await execFileAsync("git", ["-C", committedPath, "-c", "user.email=t@u", "-c", "user.name=t", "commit", "-q", "-m", "work"]);
      await manager.stop(committed.id);
      expect(existsSync(committedPath)).toBe(true);
      const { stdout: branches } = await execFileAsync("git", ["-C", repoDir, "branch", "--list", `ancientvoid/${committed.id}`]);
      expect(branches.trim()).not.toBe("");

      // A clean worktree still goes away (disk hygiene, T2.1).
      const clean = await manager.create({ adapter: "wt-keep", project: repoDir });
      await manager.stop(clean.id);
      expect(existsSync(worktrees.pathFor(clean.id))).toBe(false);
    } finally {
      await manager.shutdown();
      await rm(repoDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
      await rm(worktreesOut, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });

});
