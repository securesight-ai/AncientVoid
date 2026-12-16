import { describe, expect, it, beforeAll, afterAll } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { HubDatabase } from "../../../src/composition/db.ts";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { SessionMainSync } from "../../../src/features/sessions/application/session-main-sync.ts";
import type { EventLog, SessionCollaborators } from "../../../src/features/sessions/application/ports.ts";
import type { LiveSession } from "../../../src/features/sessions/domain/session-state.ts";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { MainSyncScheduler, WorktreeManager, type MainSyncCandidate, type MainSyncSchedulerNotice } from "../../../src/features/workspace/index.ts";
import { ProcessRunner } from "@ancientvoid/workers";
import { createSessionManager } from "../../../../../apps/hub/test/support/session-manager.ts";
import { execFileAsync, commit, mkProject, advanceOrigin, settings, countingFetch, idleAdapter } from "./main-sync-scheduler.support.ts";

/** Zählt unbehandelte Ablehnungen auf Prozessebene — ohne Handler beendet eine einzige den Hub (Node: Exit 1). */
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

describe("EPIC-P67 T67.5 — MainSyncScheduler: Takt, Modi, Entprellen", () => {
  let base: string;
  let out: string;

  beforeAll(async () => {
    base = await mkdtemp(join(tmpdir(), "ancientvoid-p67s-"));
    out = await mkdtemp(join(tmpdir(), "ancientvoid-p67s-wt-"));
  });

  afterAll(async () => {
    await rm(base, { recursive: true, force: true });
    await rm(out, { recursive: true, force: true });
  });

  function fakeCandidate(sessionId: string, projectPath: string, workdir: string, waiting: boolean): MainSyncCandidate {
    return { sessionId, projectPath, workdir, waiting };
  }

  it("AC-P67-4 (K8) — 20 Sessions eines Projekts: ein Takt, GENAU ein Fetch", async () => {
    const { repo, origin } = await mkProject(base, "k8");
    await advanceOrigin(origin, base, "k8", "neuer-stand");
    const counter = { calls: 0 };
    const notices: MainSyncSchedulerNotice[] = [];
    const wt = new WorktreeManager(join(out, "k8"));
    const created = await wt.create("k8-session", repo); // lokaler Stand (1 Commit hinter origin)
    const candidates = Array.from({ length: 20 }, (_, i) => fakeCandidate(`s-${i}`, repo, created!.path, true));
    const clock = { value: Date.parse("2026-11-18T12:00:00Z") };
    const scheduler = new MainSyncScheduler({
      settingsFor: () => settings({ checkIntervalMin: 5 }),
      candidates: () => candidates,
      apply: async () => ({ outcome: "skipped", reason: "session-busy" }),
      notice: (n) => notices.push(n),
      now: () => new Date(clock.value),
      fetch: countingFetch(counter, repo),
    });
    await scheduler.tick();
    expect(counter.calls).toBe(1);
    // BUG-0224: eine behind-Meldung je Projekt und Stand — 20 Sessions
    // erzeugen einen Row mit Anzahl, nicht 20 identische Rows.
    const behind = notices.filter((n) => n.kind === "behind");
    expect(behind).toHaveLength(1);
    expect(behind[0]).toMatchObject({ behind: 1, sessions: 20 });
  });

  it("BUG-0260: Projekt ohne Haupt-Fern — kein Fetch, keine fetch-failed-Meldung", async () => {
    const repo = join(base, "nofern-repo");
    await execFileAsync("git", ["init", "-q", "-b", "main", repo]);
    await execFileAsync("git", ["-C", repo, "config", "user.email", "test@ancientvoid.local"]);
    await execFileAsync("git", ["-C", repo, "config", "user.name", "ancientvoid test"]);
    await commit(repo, "initial", "a.txt");
    const counter = { calls: 0 };
    const notices: MainSyncSchedulerNotice[] = [];
    const wt = new WorktreeManager(join(out, "nofern"));
    const created = await wt.create("nofern-session", repo); // Stufe 1: Grund no-remote, Basis lokaler HEAD
    const clock = { value: Date.parse("2026-11-22T12:00:00Z") };
    const scheduler = new MainSyncScheduler({
      settingsFor: () => settings(),
      candidates: () => [fakeCandidate("s-nofern", repo, created!.path, true)],
      apply: async () => ({ outcome: "skipped", reason: "session-busy" }),
      notice: (n) => notices.push(n),
      now: () => new Date(clock.value),
      fetch: countingFetch(counter, repo),
    });
    await scheduler.tick();
    expect(counter.calls).toBe(0); // kein Fetch gegen ein Fern, das es nicht gibt
    expect(notices.length).toBe(0); // und keine Projekt-Meldung „fetch-failed“
  });

  it("Intervall: zweiter Takt innerhalb des Intervalls fetcht nicht; nach Ablauf wieder — und 0 = aus", async () => {
    const { repo } = await mkProject(base, "intervall");
    const counter = { calls: 0 };
    const clock = { value: Date.parse("2026-11-18T12:00:00Z") };
    const scheduler = new MainSyncScheduler({
      settingsFor: () => settings({ checkIntervalMin: 60 }),
      candidates: () => [fakeCandidate("s1", repo, repo, true)],
      apply: async () => ({ outcome: "skipped", reason: "up-to-date" }),
      notice: () => undefined,
      now: () => new Date(clock.value),
      fetch: countingFetch(counter, repo, async () => undefined),
    });
    await scheduler.tick();
    clock.value += 10 * 60_000; // 10 min später: Intervall (60) nicht erreicht
    await scheduler.tick();
    expect(counter.calls).toBe(1);
    clock.value += 55 * 60_000; // Intervall erreicht
    await scheduler.tick();
    expect(counter.calls).toBe(2);

    const off = new MainSyncScheduler({
      settingsFor: () => settings({ checkIntervalMin: 0 }),
      candidates: () => [fakeCandidate("s1", repo, repo, true)],
      apply: async () => ({ outcome: "skipped", reason: "up-to-date" }),
      notice: () => undefined,
      now: () => new Date(clock.value),
      fetch: countingFetch(counter, repo, async () => undefined),
    });
    await off.tick();
    expect(counter.calls).toBe(2); // aus: kein zusätzlicher Fetch
  });

  it("AC-P67-5 — Entprellen: gleicher Rückstand meldet sich nicht erneut, neuer meldet sich, 0 setzt zurück", async () => {
    const { repo, origin } = await mkProject(base, "debounce");
    await advanceOrigin(origin, base, "debounce", "stand-1");
    const counter = { calls: 0 };
    const notices: MainSyncSchedulerNotice[] = [];
    const wt = new WorktreeManager(join(out, "debounce"));
    const created = await wt.create("debounce-session", repo);
    const clock = { value: Date.parse("2026-11-18T12:00:00Z") };
    const scheduler = new MainSyncScheduler({
      settingsFor: () => settings({ checkIntervalMin: 5 }),
      candidates: () => [fakeCandidate("s1", repo, created!.path, true)],
      apply: async () => ({ outcome: "skipped", reason: "session-busy" }),
      notice: (n) => notices.push(n),
      now: () => new Date(clock.value),
      fetch: countingFetch(counter, repo),
    });
    await scheduler.tick();
    expect(notices.filter((n) => n.kind === "behind")).toHaveLength(1);
    expect((notices[0] as { behind: number }).behind).toBe(1);

    clock.value += 10 * 60_000;
    await scheduler.tick(); // gleicher Stand
    expect(notices.filter((n) => n.kind === "behind")).toHaveLength(1);

    await advanceOrigin(origin, base, "debounce", "stand-2"); // neuer Rückstand
    clock.value += 10 * 60_000;
    await scheduler.tick();
    expect(notices.filter((n) => n.kind === "behind")).toHaveLength(2);
    expect((notices[1] as { behind: number }).behind).toBe(2);

    //Fetch-Fehler entprellt: kaputtes Remote, zwei Takte → eine failed-Meldung
    await execFileAsync("git", ["-C", repo, "remote", "set-url", "origin", join(base, "weg.git")]);
    clock.value += 10 * 60_000;
    await scheduler.tick();
    clock.value += 10 * 60_000;
    await scheduler.tick();
    expect(notices.filter((n) => n.kind === "failed")).toHaveLength(1);
  });

  it("auto + clean-only + wartende Session: Merge läuft real, 'applied'-Meldung, kein zweiter Fetch durch apply", async () => {
    const { repo, origin } = await mkProject(base, "auto");
    const counter = { calls: 0 };
    const notices: MainSyncSchedulerNotice[] = [];

    const db = new HubDatabase(":memory:");
    const registry = new AdapterRegistry();
    registry.register("idle", idleAdapter);
    const worktrees = new WorktreeManager(join(out, "auto"));
    const manager = createSessionManager({
                                         db: db,
                                         events: new EventStore(join(out, "auto")),
                                         adapters: registry,
                                         workers: new ProcessRunner(),
                                         workplace: worktrees,
                                         dailyCapUsd: null,
                                         reportingSinks: [],
                                         observability: {},
                                         defaultPermissionMode: null,
                                         mainSyncSettings: () => settings({ checkIntervalMin: 5 }),
                                       });
    try {
      // Session startet per Stufe-1 auf origin/main (fetch-base)
      const record = await manager.create({ adapter: "idle", project: repo, prompt: "arbeite" }, "pc");
      const deadline = Date.now() + 8000;
      while (manager.get(record.id)?.status !== "idle" && Date.now() < deadline) await new Promise((r) => setTimeout(r, 20));
      await advanceOrigin(origin, base, "auto", "neuer-stand");

      const clock = { value: Date.parse("2026-11-18T12:00:00Z") };
      const scheduler = new MainSyncScheduler({
        settingsFor: () => settings({ checkIntervalMin: 5, behindAction: "auto", autoMerge: "clean-only" }),
        candidates: () => manager.mainSyncCandidates(),
        apply: (sessionId) => manager.mainSyncApply(sessionId, { skipFetch: true }),
        notice: (n) => notices.push(n),
        now: () => new Date(clock.value),
        fetch: countingFetch(counter, repo),
      });
      await scheduler.tick();
      expect(counter.calls).toBe(1); // ein Fetch je Projekt — apply hat KEINEN zweiten gemacht
      const applied = notices.find((n) => n.kind === "applied");
      expect(applied).toBeDefined();
      const wt = manager.workdirOf(record.id)!;
      const { stdout: head } = await execFileAsync("git", ["-C", wt, "rev-parse", "HEAD"]);
      const { stdout: originHead } = await execFileAsync("git", ["--git-dir", origin, "rev-parse", "main"]);
      expect(head.trim()).toBe(originHead.trim()); // Fast-Forward auf origin/main
      const events = await manager.tail(record.id, 0);
      expect(events.some((e) => (e.payload as { kind?: string }).kind === "workspace.main_sync_applied")).toBe(true);
    } finally {
      await manager.shutdown();
    }
  });

  it("auto + busy Session: nur Meldung, kein Merge-Versuch (AC-P67-6)", async () => {
    const { repo, origin } = await mkProject(base, "autobusy");
    await advanceOrigin(origin, base, "autobusy", "neuer-stand");
    const counter = { calls: 0 };
    const notices: MainSyncSchedulerNotice[] = [];
    const wt = new WorktreeManager(join(out, "autobusy"));
    const created = await wt.create("autobusy-session", repo);
    let applyCalls = 0;
    const scheduler = new MainSyncScheduler({
      settingsFor: () => settings({ checkIntervalMin: 5, behindAction: "auto", autoMerge: "clean-only" }),
      candidates: () => [fakeCandidate("s1", repo, created!.path, false)], // nicht wartend
      apply: async () => {
        applyCalls += 1;
        return { outcome: "skipped", reason: "session-busy" };
      },
      notice: (n) => notices.push(n),
      now: () => new Date(Date.parse("2026-11-18T12:00:00Z")),
      fetch: countingFetch(counter, repo),
    });
    await scheduler.tick();
    expect(applyCalls).toBe(0);
    expect(notices.filter((n) => n.kind === "behind")).toHaveLength(1);
  });

  it("auto + Konflikt (Probelauf): 'conflict'-Meldung mit Dateiliste, kein apply", async () => {
    const { repo, origin } = await mkProject(base, "autoconflict");
    const wt = new WorktreeManager(join(out, "autoconflict"));
    const created = await wt.create("autoconflict-session", repo);
    await commit(created!.path, "session-seite", "gemeinsam.txt", "session\n");
    await advanceOrigin(origin, base, "autoconflict", "origin-seite", "gemeinsam.txt");
    const counter = { calls: 0 };
    const notices: MainSyncSchedulerNotice[] = [];
    let applyCalls = 0;
    const scheduler = new MainSyncScheduler({
      settingsFor: () => settings({ checkIntervalMin: 5, behindAction: "auto", autoMerge: "clean-only" }),
      candidates: () => [fakeCandidate("s1", repo, created!.path, true)],
      apply: async () => {
        applyCalls += 1;
        return { outcome: "conflict", files: [] };
      },
      notice: (n) => notices.push(n),
      now: () => new Date(Date.parse("2026-11-18T12:00:00Z")),
      fetch: countingFetch(counter, repo),
    });
    await scheduler.tick();
    expect(applyCalls).toBe(0);
    expect(notices).toContainEqual(expect.objectContaining({ kind: "conflict", files: ["gemeinsam.txt"] }));
  });

  it("autoMerge: off verhält sich wie notify — kein autonomer Merge", async () => {
    const { repo, origin } = await mkProject(base, "automeroff");
    await advanceOrigin(origin, base, "automeroff", "neuer-stand");
    const counter = { calls: 0 };
    const notices: MainSyncSchedulerNotice[] = [];
    const wt = new WorktreeManager(join(out, "automeroff"));
    const created = await wt.create("automeroff-session", repo);
    let applyCalls = 0;
    const scheduler = new MainSyncScheduler({
      settingsFor: () => settings({ checkIntervalMin: 5, behindAction: "auto", autoMerge: "off" }),
      candidates: () => [fakeCandidate("s1", repo, created!.path, true)],
      apply: async () => {
        applyCalls += 1;
        return { outcome: "skipped", reason: "session-busy" };
      },
      notice: (n) => notices.push(n),
      now: () => new Date(Date.parse("2026-11-18T12:00:00Z")),
      fetch: countingFetch(counter, repo),
    });
    await scheduler.tick();
    expect(applyCalls).toBe(0);
    expect(notices.filter((n) => n.kind === "behind")).toHaveLength(1);
  });

  it("zwei Projekte: zwei Fetches, je Projekt einer", async () => {
    const a = await mkProject(base, "multi-a");
    const b = await mkProject(base, "multi-b");
    const counter = { calls: 0 };
    const scheduler = new MainSyncScheduler({
      settingsFor: () => settings({ checkIntervalMin: 5 }),
      candidates: () => [
        fakeCandidate("s1", a.repo, a.repo, true),
        fakeCandidate("s2", a.repo, a.repo, true),
        fakeCandidate("s3", b.repo, b.repo, true),
      ],
      apply: async () => ({ outcome: "skipped", reason: "up-to-date" }),
      notice: () => undefined,
      now: () => new Date(Date.parse("2026-11-18T12:00:00Z")),
      fetch: async (projectPath) => {
        counter.calls += 1;
        await execFileAsync("git", ["-C", projectPath, "fetch", "-q", "origin", "+refs/heads/main:refs/remotes/origin/main"]);
      },
    });
    await scheduler.tick();
    expect(counter.calls).toBe(2);
  });

  it("BUG-0224 — Fetch-Fehler meldet je Projekt, nicht je Session; gleiche Lage nicht je Takt", async () => {
    const { repo } = await mkProject(base, "fetchfail");
    const notices: MainSyncSchedulerNotice[] = [];
    const clock = { value: Date.parse("2026-11-19T12:00:00Z") };
    const scheduler = new MainSyncScheduler({
      settingsFor: () => settings({ checkIntervalMin: 5 }),
      candidates: () => [fakeCandidate("s1", repo, repo, true), fakeCandidate("s2", repo, repo, true), fakeCandidate("s3", repo, repo, true)],
      apply: async () => ({ outcome: "skipped", reason: "up-to-date" }),
      notice: (n) => notices.push(n),
      now: () => new Date(clock.value),
      fetch: async () => {
        throw new Error("netz weg");
      },
    });
    await scheduler.tick();
    clock.value += 10 * 60_000;
    await scheduler.tick();
    expect(notices.filter((n) => n.kind === "failed")).toHaveLength(1);
  });

  it("BUG-0224 — dauerhaft scheiterndes apply: eine Meldung je Ursache, nicht je Takt", async () => {
    const { repo, origin } = await mkProject(base, "applyfail");
    await advanceOrigin(origin, base, "applyfail", "neuer-stand");
    const notices: MainSyncSchedulerNotice[] = [];
    const wt = new WorktreeManager(join(out, "applyfail"));
    const created = await wt.create("applyfail-session", repo);
    const clock = { value: Date.parse("2026-11-19T12:00:00Z") };
    const scheduler = new MainSyncScheduler({
      settingsFor: () => settings({ checkIntervalMin: 5, behindAction: "auto", autoMerge: "clean-only" }),
      candidates: () => [fakeCandidate("s1", repo, created!.path, true)],
      apply: async () => ({ outcome: "failed", reason: "merge-lock" }),
      notice: (n) => notices.push(n),
      now: () => new Date(clock.value),
      fetch: countingFetch({ calls: 0 }, repo),
    });
    await scheduler.tick();
    clock.value += 10 * 60_000;
    await scheduler.tick();
    expect(notices.filter((n) => n.kind === "failed" && n.reason === "merge-lock")).toHaveLength(1);
  });

  it("BUG-0224 — stehender Konflikt: gleiche Dateiliste meldet sich je Session nur einmal", async () => {
    const { repo, origin } = await mkProject(base, "conflictdedup");
    const wt = new WorktreeManager(join(out, "conflictdedup"));
    const created = await wt.create("conflictdedup-session", repo);
    await commit(created!.path, "session-seite", "gemeinsam.txt", "session\n");
    await advanceOrigin(origin, base, "conflictdedup", "origin-seite", "gemeinsam.txt");
    const notices: MainSyncSchedulerNotice[] = [];
    const clock = { value: Date.parse("2026-11-19T12:00:00Z") };
    const scheduler = new MainSyncScheduler({
      settingsFor: () => settings({ checkIntervalMin: 5, behindAction: "auto", autoMerge: "clean-only" }),
      candidates: () => [fakeCandidate("s1", repo, created!.path, true)],
      apply: async () => ({ outcome: "conflict", files: [] }),
      notice: (n) => notices.push(n),
      now: () => new Date(clock.value),
      fetch: countingFetch({ calls: 0 }, repo),
    });
    await scheduler.tick();
    clock.value += 10 * 60_000;
    await scheduler.tick();
    expect(notices.filter((n) => n.kind === "conflict")).toHaveLength(1);
  });

  it("BUG-0401 a — settingsFor wirft: keine unbehandelte Ablehnung, eine Warnung mit Projekt und Fehler, nächster Takt läuft", async () => {
    const { repo } = await mkProject(base, "bug0401a");
    const counter = { calls: 0 };
    const warnings: { message: string; fields?: Record<string, unknown> }[] = [];
    let broken = true;
    const clock = { value: Date.parse("2026-12-16T12:00:00Z") };
    const scheduler = new MainSyncScheduler({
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
    const scheduler = new MainSyncScheduler({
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
    const wt = new WorktreeManager(join(out, "bug0401b"));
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
    const scheduler = new MainSyncScheduler({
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
    const wt = new WorktreeManager(join(out, "bug0401err"));
    const created = await wt.create("bug0401err-session", repo);
    const notices: MainSyncSchedulerNotice[] = [];
    const clock = { value: Date.parse("2026-12-16T12:00:00Z") };
    let applyCalls = 0;
    const atApply = signal();
    const scheduler = new MainSyncScheduler({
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
