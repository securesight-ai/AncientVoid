import { describe, expect, it, beforeAll, afterAll } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Adapter } from "@ancientvoid/contracts";
import { basicFeatures, MAIN_SYNC_DEFAULTS } from "@ancientvoid/contracts";
import type { SessionsService as SessionManager } from "../../../src/features/sessions/application/sessions-service.ts";
import { HubDatabase } from "../../../src/composition/db.ts";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { WorktreeManager } from "../../../src/features/workspace/index.ts";
import { ProcessRunner } from "@ancientvoid/workers";
import { createSessionManager } from "../../../../../apps/hub/test/support/session-manager.ts";
import { advanceOrigin, commit, execFileAsync, headSha, io, mkProject } from "./main-sync-scheduler.support.ts";

function adapter(sleepMs: number, persistent = false): Adapter {
  return {
    id: sleepMs > 0 ? "busy" : "idle",
    version: "0.0.1",
    capabilities: () => ({ reasoning: false, tools: false, cost: false, steer: true, usage: false, nativeDiscovery: "none", nativeResume: "none", features: basicFeatures({ followUp: true, interrupt: true }) }),
    async start(_spec, ctx) {
      // Ein fortbestehender Worker lebt nach dem Zug weiter (wie ein ACP-Agent zwischen zwei Zügen).
      await ctx.spawnWorker(["sh", "-c", sleepMs > 0 ? `sleep ${sleepMs}` : persistent ? "sleep 30" : "true"], persistent ? { persistent: true } : undefined);
      // Bei einem fortbestehenden Worker meldet der Adapter das Zugende selbst (ADR-0013 Nachtrag).
      if (persistent) void ctx.turn?.("idle");
      return { sessionId: ctx.sessionId };
    },
    async steer() {
      return { ok: true };
    },
    async status() {
      return { state: "healthy" as const };
    },
    async stop() {},
  };
}

describe("EPIC-P67 T67.4 — SessionManager: Check/Apply, Gating, Journal, K7-Faltung", () => {
  let base: string;
  let out: string;

  beforeAll(async () => {
    base = await mkdtemp(join(tmpdir(), "ancientvoid-p67sm-"));
    out = await mkdtemp(join(tmpdir(), "ancientvoid-p67sm-wt-"));
  });

  afterAll(async () => {
    await rm(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    await rm(out, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });

  async function setupManager(repo: string, name: string, busy = false, persistentWorker = false) {
    const db = new HubDatabase(":memory:");
    const registry = new AdapterRegistry();
    registry.register("a", () => adapter(busy ? 30 : 0, persistentWorker));
    const worktrees = new WorktreeManager(join(out, name), io);
    const manager = createSessionManager({
                                         db: db,
                                         events: new EventStore(join(out, name)),
                                         adapters: registry,
                                         workers: new ProcessRunner(),
                                         workplace: worktrees,
                                         dailyCapUsd: null,
                                         reportingSinks: [],
                                         observability: {},
                                         defaultPermissionMode: null,
                                         mainSyncSettings: () => ({ ...MAIN_SYNC_DEFAULTS }),
                                       });
    return manager;
  }

  async function waitStatus(manager: SessionManager, id: string, status: string) {
    const deadline = Date.now() + 10_000;
    while (manager.get(id)?.status !== status && Date.now() < deadline) await new Promise((r) => setTimeout(r, 20));
  }

  it("Check: fetcht, misst, probet — Event main_sync_checked im Verlauf, lastSyncedAt null", async () => {
    const { repo, origin } = await mkProject(base, "sm-check");
    const manager = await setupManager(repo, "sm-check");
    try {
      const record = await manager.create({ adapter: "a", project: repo, prompt: "arbeite" }, "pc");
      await waitStatus(manager, record.id, "idle");
      await advanceOrigin(origin, base, "sm-check", "neuer-stand");
      const check = await manager.mainSyncCheck(record.id);
      expect(check).toMatchObject({ branch: "main", behind: 1, ahead: 0, clean: true, conflicts: null, lastSyncedAt: null });
      const events = await manager.tail(record.id, 0);
      const kinds = events.map((e) => (e.payload as { kind?: string }).kind);
      expect(kinds).toContain("workspace.main_sync_checked");
    } finally {
      await manager.shutdown();
    }
  });

  it("Apply auf wartender Session: Merge läuft, Event main_sync_applied, Worktree steht auf neuem Stand", async () => {
    const { repo, origin } = await mkProject(base, "sm-apply");
    const manager = await setupManager(repo, "sm-apply");
    try {
      const record = await manager.create({ adapter: "a", project: repo, prompt: "arbeite" }, "pc");
      await waitStatus(manager, record.id, "idle");
      await advanceOrigin(origin, base, "sm-apply", "neuer-stand");
      const result = await manager.mainSyncApply(record.id);
      expect(result.outcome).toBe("applied");
      const wt = manager.workdirOf(record.id)!;
      expect(await headSha(wt)).not.toBe(record.worktreeSha);
      const events = await manager.tail(record.id, 0);
      const applied = events.find((e) => (e.payload as { kind?: string }).kind === "workspace.main_sync_applied");
      expect(applied?.payload).toMatchObject({ kind: "workspace.main_sync_applied", from: expect.any(String), to: expect.any(String) });
      // K7: lastSyncedAt faltet sich aus dem Event-Strom (JSONL), nicht aus Speicher
      const check = await manager.mainSyncCheck(record.id);
      expect(check.lastSyncedAt).toBe(applied!.ts);
      expect(check.behind).toBe(0);
    } finally {
      await manager.shutdown();
    }
  });

  it("AC-P67-6 — laufender Zug: kein Merge, skipped session-busy mit Event, Worktree unverändert", async () => {
    const { repo, origin } = await mkProject(base, "sm-busy");
    await advanceOrigin(origin, base, "sm-busy", "neuer-stand");
    const manager = await setupManager(repo, "sm-busy", true);
    try {
      const record = await manager.create({ adapter: "a", project: repo, prompt: "arbeite" }, "pc");
      await waitStatus(manager, record.id, "working");
      const before = await headSha(manager.workdirOf(record.id)!);
      const result = await manager.mainSyncApply(record.id);
      // Die Meldung nennt, was offen ist — nicht nur den Status.
      expect(result).toMatchObject({ outcome: "skipped", reason: "session-busy", detail: "Session ist working, offen: 1 Zug-Prozess — Merge nur auf wartender Session (AC-P67-6)" });
      expect(await headSha(manager.workdirOf(record.id)!)).toBe(before);
      const events = await manager.tail(record.id, 0);
      expect(events.some((e) => (e.payload as { kind?: string }).kind === "workspace.main_sync_skipped")).toBe(true);
      await manager.stop(record.id, "pc");
    } finally {
      await manager.shutdown();
    }
  });

  it("BUG-0479 — wartende Session mit fortbestehendem Worker (EPIC-P14): Merge läuft, kein session-busy", async () => {
    const { repo, origin } = await mkProject(base, "sm-persistent");
    const manager = await setupManager(repo, "sm-persistent", false, true);
    try {
      const record = await manager.create({ adapter: "a", project: repo, prompt: "arbeite" }, "pc");
      await waitStatus(manager, record.id, "idle");
      expect(manager.get(record.id)).toMatchObject({ status: "idle", persistentWorker: true });
      await advanceOrigin(origin, base, "sm-persistent", "neuer-stand");
      expect(manager.mainSyncCandidates().find((kandidat) => kandidat.sessionId === record.id)?.waiting).toBe(true);
      const result = await manager.mainSyncApply(record.id);
      expect(result.outcome).toBe("applied");
      expect(await headSha(manager.workdirOf(record.id)!)).not.toBe(record.worktreeSha);
      // Der Worker hat den Merge überlebt.
      expect(manager.get(record.id)).toMatchObject({ status: "idle", persistentWorker: true });
      const events = await manager.tail(record.id, 0);
      expect(events.some((e) => (e.payload as { kind?: string }).kind === "workspace.main_sync_skipped")).toBe(false);
    } finally {
      await manager.shutdown();
    }
  });

  it("Konflikt über den SessionManager: Event main_sync_conflict mit Dateiliste (AC-P67-7)", async () => {
    const { repo, origin } = await mkProject(base, "sm-konflikt");
    const manager = await setupManager(repo, "sm-konflikt");
    try {
      const record = await manager.create({ adapter: "a", project: repo, prompt: "arbeite" }, "pc");
      await waitStatus(manager, record.id, "idle");
      const wt = manager.workdirOf(record.id)!;
      await commit(wt, "session-seite", "gemeinsam.txt", "session\n");
      await advanceOrigin(origin, base, "sm-konflikt", "origin-seite", "gemeinsam.txt");
      const check = await manager.mainSyncCheck(record.id);
      expect(check.conflicts).toEqual(["gemeinsam.txt"]);
      const result = await manager.mainSyncApply(record.id);
      expect(result).toEqual({ outcome: "conflict", files: ["gemeinsam.txt"] });
      const events = await manager.tail(record.id, 0);
      const conflict = events.find((e) => (e.payload as { kind?: string }).kind === "workspace.main_sync_conflict");
      expect(conflict?.payload).toMatchObject({ kind: "workspace.main_sync_conflict", files: ["gemeinsam.txt"] });
    } finally {
      await manager.shutdown();
    }
  });

  it("Fetch-Fehler beim Check: main_sync_failed-Event, Check wirft ehrlich (Regel 6)", async () => {
    const { repo } = await mkProject(base, "sm-offline");
    await execFileAsync("git", ["-C", repo, "remote", "set-url", "origin", join(base, "gibt-es-nicht.git")]);
    const manager = await setupManager(repo, "sm-offline");
    try {
      const record = await manager.create({ adapter: "a", project: repo, prompt: "arbeite" }, "pc");
      await waitStatus(manager, record.id, "idle");
      await expect(manager.mainSyncCheck(record.id)).rejects.toThrow(/gescheitert/);
      const events = await manager.tail(record.id, 0);
      expect(events.some((e) => (e.payload as { kind?: string }).kind === "workspace.main_sync_failed")).toBe(true);
    } finally {
      await manager.shutdown();
    }
  });

  it("BUG-0260: Projekt ohne Haupt-Fern — benannter Grund statt Fehler-Event in der Sessions-Akte", async () => {
    const repo = join(base, "nofern-repo");
    await execFileAsync("git", ["init", "-q", "-b", "main", repo]);
    await execFileAsync("git", ["-C", repo, "config", "user.email", "test@ancientvoid.local"]);
    await execFileAsync("git", ["-C", repo, "config", "user.name", "ancientvoid test"]);
    await commit(repo, "initial", "a.txt");
    const manager = await setupManager(repo, "nofern");
    try {
      const record = await manager.create({ adapter: "a", project: repo, prompt: "arbeite" }, "pc");
      await waitStatus(manager, record.id, "idle");
      await expect(manager.mainSyncCheck(record.id)).rejects.toThrow(/kein Haupt-Fern/);
      const kinds = (await manager.tail(record.id, 0)).map((e) => (e.payload as { kind?: string }).kind);
      expect(kinds).not.toContain("workspace.main_sync_failed");
      expect(kinds).toContain("workspace.main_sync_skipped"); // Grund no-remote, benannt statt Fehler
      // Stufe 1 bleibt unberuehrt: der Worktree entstand auf lokalem HEAD (reason no-remote)
      expect(manager.workdirOf(record.id)).toBeTruthy();
    } finally {
      await manager.shutdown();
    }
  });

  it("Ohne Worktree-Isolation (direkter Modus): Check/Apply werfen mit benanntem Grund", async () => {
    const db = new HubDatabase(":memory:");
    const registry = new AdapterRegistry();
    registry.register("a", () => adapter(0));
    const manager = createSessionManager({
                                         db: db,
                                         events: new EventStore(join(out, "sm-direct")),
                                         adapters: registry,
                                         workers: new ProcessRunner(),
                                       }); // kein WorktreeManager
    const nonGit = await mkdtemp(join(tmpdir(), "ancientvoid-p67-nongit-"));
    try {
      const record = await manager.create({ adapter: "a", project: nonGit, prompt: "arbeite" }, "pc");
      await waitStatus(manager, record.id, "idle");
      await expect(manager.mainSyncCheck(record.id)).rejects.toThrow(/Worktree-Isolation/);
      await expect(manager.mainSyncApply(record.id)).rejects.toThrow(/Worktree-Isolation/);
    } finally {
      await manager.shutdown();
      await rm(nonGit, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });
});
