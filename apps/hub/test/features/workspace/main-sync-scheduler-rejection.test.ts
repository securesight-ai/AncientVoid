import { describe, expect, it, beforeAll, afterAll } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SessionMainSync } from "../../../src/features/sessions/application/session-main-sync.ts";
import type { EventLog, SessionCollaborators } from "../../../src/features/sessions/application/ports.ts";
import type { LiveSession } from "../../../src/features/sessions/domain/session-state.ts";
import { MainSyncScheduler, WorktreeManager, type MainSyncSchedulerNotice } from "../../../src/features/workspace/index.ts";
import { execFileAsync, mkProject, advanceOrigin, settings, countingFetch, fakeCandidate } from "./main-sync-scheduler.support.ts";
import { createNodeWorkspaceIo } from "../../../src/features/workspace/index.ts";

const io = createNodeWorkspaceIo(process.env);

function listenUnhandled(): { seen: unknown[]; stop: () => void } {
  const seen: unknown[] = [];
  const listener = (err: unknown) => {
    seen.push(err);
  };
  process.on("unhandledRejection", listener);
  return { seen, stop: () => process.off("unhandledRejection", listener) };
}

/** Ein Turn weiter: Node meldet eine Ablehnung ohne Handler am Ende des Turns, in dem sie entsteht. */
function turn(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

/** Executor-Form: lib ist ES2023, Promise.withResolvers noch nicht typisiert. */
function signal(): { promise: Promise<void>; fire: () => void } {
  let fire!: () => void;
  const promise = new Promise<void>((resolve) => {
    fire = resolve;
  });
  return { promise, fire };
}

describe("BUG-0401: MainSyncScheduler — ein ablehnender Takt beendet den Hub nicht", () => {
  let base: string;
  let out: string;

  beforeAll(async () => {
    base = await mkdtemp(join(tmpdir(), "ancientvoid-ms-reject-"));
    out = await mkdtemp(join(tmpdir(), "ancientvoid-ms-reject-wt-"));
  });

  afterAll(async () => {
    await rm(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    await rm(out, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });

  it("BUG-0401 a — settingsFor wirft: keine unbehandelte Ablehnung, eine Warnung mit Projekt und Fehler, nächster Takt läuft", async () => {
    const { repo } = await mkProject(base, "bug0401a");
    const counter = { calls: 0 };
    const warnings: { message: string; fields?: Record<string, unknown> }[] = [];
    let broken = true;
    const clock = { value: Date.parse("2026-12-16T12:00:00Z") };
    const scheduler = new MainSyncScheduler({ io,
      settingsFor: () => {
        if (broken) throw new Error("boom: settingsFor");
        return settings({ checkIntervalMin: 5 });
      },
      candidates: () => [fakeCandidate("s1", repo, repo, true)],
      apply: async () => ({ outcome: "skipped", reason: "session-busy" }),
      notice: () => undefined,
      warn: (message, fields) => warnings.push({ message, ...(fields && { fields }) }),
      now: () => new Date(clock.value),
      fetch: countingFetch(counter, repo, async () => undefined),
    });
    const unhandled = listenUnhandled();
    try {
      void scheduler.tick(); // wie Timer und Hub-Start (boot-lifecycle.ts): ohne Handler
      await turn();
      expect(unhandled.seen).toHaveLength(0);
      expect(warnings).toHaveLength(1);
      expect(warnings[0]?.fields).toMatchObject({ projectPath: repo, err: "boom: settingsFor" });
      expect(counter.calls).toBe(0); // das Projekt ist übersprungen

      broken = false;
      clock.value += 10 * 60_000;
      await scheduler.tick();
      expect(counter.calls).toBe(1);
    } finally {
      unhandled.stop();
    }
  });

  it("BUG-0401 — candidates() wirft: Warnung statt unbehandelter Ablehnung, nächster Takt läuft", async () => {
    const { repo } = await mkProject(base, "bug0401cand");
    const counter = { calls: 0 };
    const warnings: { message: string; fields?: Record<string, unknown> }[] = [];
    let broken = true;
    const scheduler = new MainSyncScheduler({ io,
      settingsFor: () => settings({ checkIntervalMin: 5 }),
      candidates: () => {
        if (broken) throw new Error("boom: candidates");
        return [fakeCandidate("s1", repo, repo, true)];
      },
      apply: async () => ({ outcome: "skipped", reason: "session-busy" }),
      notice: () => undefined,
      warn: (message, fields) => warnings.push({ message, ...(fields && { fields }) }),
      now: () => new Date(Date.parse("2026-12-16T12:00:00Z")),
      fetch: countingFetch(counter, repo, async () => undefined),
    });
    const unhandled = listenUnhandled();
    try {
      void scheduler.tick(); // wie Timer und Hub-Start (boot-lifecycle.ts): ohne Handler
      await turn();
      expect(unhandled.seen).toHaveLength(0);
      expect(warnings).toEqual([expect.objectContaining({ fields: expect.objectContaining({ err: "boom: candidates" }) })]);

      broken = false;
      await scheduler.tick();
      expect(counter.calls).toBe(1);
    } finally {
      unhandled.stop();
    }
  });

  it("BUG-0401 b — Session zwischen candidates() und apply() nicht mehr live: kein Merge, keine Meldung, keine unbehandelte Ablehnung", async () => {
    const { repo, origin } = await mkProject(base, "bug0401b");
    await advanceOrigin(origin, base, "bug0401b", "neuer-stand");
    const wt = new WorktreeManager(join(out, "bug0401b"), io);
    const created = await wt.create("bug0401b-session", repo);
    const sessionId = "s-bug0401b";
    const session = { record: { id: sessionId, project: repo, workspaceMode: "worktree", status: "idle" }, workdir: created!.path, worktreeIsolated: true, activities: new Map() } as unknown as LiveSession;
    const live = new Map<string, LiveSession>([[sessionId, session]]);
    // das echte mainSyncApply (Use-Case mit Fake-Ports): bricht am Live-Lookup ab, bevor es einen Port braucht
    const mainSync = new SessionMainSync({
      live,
      store: {} as EventLog,
      collaborators: { workspace: {} } as unknown as SessionCollaborators,
      mainSyncSettings: () => settings(),
      emitSystem: async () => undefined,
    });
    const notices: MainSyncSchedulerNotice[] = [];
    const atLookup = signal();
    const scheduler = new MainSyncScheduler({ io,
      settingsFor: () => settings({ checkIntervalMin: 5, behindAction: "auto", autoMerge: "clean-only" }),
      candidates: () => mainSync.candidates(),
      apply: async (id) => {
        try {
          return await mainSync.apply(id, { skipFetch: true });
        } finally {
          atLookup.fire();
        }
      },
      notice: (n) => notices.push(n),
      now: () => new Date(Date.parse("2026-12-16T12:00:00Z")),
      fetch: async () => {
        await execFileAsync("git", ["-C", repo, "fetch", "-q", "origin", "+refs/heads/main:refs/remotes/origin/main"]);
        live.delete(sessionId); // Session wird beendet/archiviert, während der Takt läuft
      },
    });
    const unhandled = listenUnhandled();
    try {
      void scheduler.tick(); // wie Timer und Hub-Start (boot-lifecycle.ts): ohne Handler
      await atLookup.promise;
      await turn();
      expect(unhandled.seen).toHaveLength(0);
      expect(notices).toHaveLength(0);
    } finally {
      unhandled.stop();
    }
  });

  it("BUG-0401 — apply lehnt für eine weiter lebende Session ab: eine failed-Meldung mit Session und Fehler, nächster Takt läuft", async () => {
    const { repo, origin } = await mkProject(base, "bug0401err");
    await advanceOrigin(origin, base, "bug0401err", "neuer-stand");
    const wt = new WorktreeManager(join(out, "bug0401err"), io);
    const created = await wt.create("bug0401err-session", repo);
    const notices: MainSyncSchedulerNotice[] = [];
    const clock = { value: Date.parse("2026-12-16T12:00:00Z") };
    let applyCalls = 0;
    const atApply = signal();
    const scheduler = new MainSyncScheduler({ io,
      settingsFor: () => settings({ checkIntervalMin: 5, behindAction: "auto", autoMerge: "clean-only" }),
      candidates: () => [fakeCandidate("s1", repo, created!.path, true)],
      apply: async () => {
        applyCalls += 1;
        atApply.fire();
        throw new Error("boom: merge");
      },
      notice: (n) => notices.push(n),
      now: () => new Date(clock.value),
      fetch: countingFetch({ calls: 0 }, repo),
    });
    const unhandled = listenUnhandled();
    try {
      void scheduler.tick(); // wie Timer und Hub-Start (boot-lifecycle.ts): ohne Handler
      await atApply.promise;
      await turn();
      expect(unhandled.seen).toHaveLength(0);
      const failed = notices.filter((n) => n.kind === "failed");
      expect(failed).toEqual([expect.objectContaining({ sessionId: "s1", projectPath: repo, reason: "apply-failed", detail: "boom: merge" })]);

      clock.value += 10 * 60_000;
      await scheduler.tick();
      expect(applyCalls).toBe(2);
      expect(notices.filter((n) => n.kind === "failed")).toHaveLength(1); // gleicher Fehler: keine Flut (BUG-0224)
    } finally {
      unhandled.stop();
    }
  });
});
