import { describe, expect, it } from "vitest";
import { defaultRunsClock, defaultRunsIds, defaultRunsIo } from "../../../src/features/runs/index.ts";
import { createEvaluationLauncher } from "../../../src/features/runs/application/evaluation-launcher.ts";
import type { RunsChild, RunsIo } from "../../../src/features/runs/application/ports.ts";

/** EPIC-P112 T112.124: der Launcher liest über das I/O seiner Instanz, nicht über einen Modulzustand. */
describe("EvaluationLauncher (T112.124)", () => {
  const missing = Object.assign(new Error("fehlt"), { code: "ENOENT" });
  const counted = () => {
    const dirs: string[] = [];
    const io = {
      ...defaultRunsIo(),
      readFileUtf8: async () => { throw missing; },
      readdir: async (path: string) => { dirs.push(path); throw missing; },
    };
    return { dirs, io };
  };
  /** T112.142: Umgebung, Uhr, Zufall und Fehlerkanal kommen aus den Deps — hier stumm. */
  const quiet = { env: {}, clock: defaultRunsClock(), ids: defaultRunsIds(), log: () => undefined };

  it("zwei Instanzen lesen jeweils ihr eigenes Verzeichnis über ihr eigenes I/O", async () => {
    const one = counted();
    const two = counted();
    const a = createEvaluationLauncher({ ...quiet, dataDir: "/daten/eins", io: one.io });
    const b = createEvaluationLauncher({ ...quiet, dataDir: "/daten/zwei", io: two.io });
    expect(await a.list()).toEqual({ presets: [], runs: [] });
    expect(one.dirs).toEqual(["/daten/eins/evaluation"]);
    expect(two.dirs).toEqual([]);
    expect(await b.list()).toEqual({ presets: [], runs: [] });
    expect(two.dirs).toEqual(["/daten/zwei/evaluation"]);
    expect(one.dirs).toHaveLength(1);
  });
});

/** EPIC-P112 T112.142: ein Lauf von Start bis Ende — Presets, Runner-Umgebung, Journal und Fehlerkanal über Fakes. */
describe("EvaluationLauncher.start (T112.142)", () => {
  const launch = { series: "eval-1700000000000-01234567", preset: "main", repo: "/repo", startedAt: "2023-11-14T22:13:20.000Z", state: "running" };
  const journal = "/daten/evaluation/run-eval-1700000000000-01234567.jsonl";
  const line = (state: string) => JSON.stringify({ ...launch, state }) + "\n";
  /** Die Microtasks des Close-Handlers (Journal, Aufräumen) laufen vor dem nächsten Makrotask.
   * Executor-Form: lib ist ES2023, Promise.withResolvers noch nicht typisiert. */
  const settled = () => new Promise<void>((resolve) => setImmediate(resolve));

  function hub(failJournalUpdate = false) {
    const files: Record<string, string> = {
      "/daten/evaluation/presets.json": JSON.stringify([
        { id: "main", label: "Haupt", repo: "/repo", protocol: "/p/protocol.json", scratch: "/scratch", origin: "http://127.0.0.1:1/", tokenFile: "/p/token" },
      ]),
      "/p/protocol.json": JSON.stringify({ repoScan: { repo: "/repo" } }),
      "/p/token": " tok\n",
    };
    const appended: [string, string][] = [];
    const log: [string, unknown][] = [];
    const listeners: Record<string, unknown> = {};
    let writes = 0, sequence = 0;
    let spawned: Parameters<RunsIo["spawnNode"]> | null = null;
    const child: RunsChild = {
      connected: true,
      disconnect() {},
      once(event, cb) { listeners[event] = cb; },
    };
    const io: RunsIo = {
      ...defaultRunsIo(),
      readFileUtf8: async (path) => {
        const text = files[path];
        if (text === undefined) throw Object.assign(new Error("fehlt"), { code: "ENOENT" });
        return text;
      },
      mkdir: async () => {},
      appendFile: async (path, data) => {
        // Der zweite Schreibvorgang ist das Nachtragen des Endzustands nach dem Close.
        writes++;
        if (failJournalUpdate && writes === 2) throw new Error("voll");
        appended.push([path, data]);
      },
      openExclusive: async () => ({ fd: 3, close: async () => {} }),
      spawnNode: (args, opts) => { spawned = [args, opts]; return child; },
    };
    return {
      appended, log, files,
      spawned: () => spawned,
      emit: (event: "error" | "close", value: unknown) => { (listeners[event] as (value: unknown) => void)?.(value); },
      launcher: () => createEvaluationLauncher({
        dataDir: "/daten", io, env: { PATH: "/bin" },
        clock: { nowMs: () => 1_700_000_000_000, nowIso: () => "2023-11-14T22:13:20.000Z" },
        ids: { newId: () => (sequence++ === 0 ? "01234567" : "abcdef01") },
        log: (message, error) => { log.push([message, error]); },
      }),
    };
  }

  it("P129: höchstens ein wartender Lauf, erst nach Prozessende starten", async () => {
    const h = hub();
    const launcher = h.launcher();
    await launcher.start("main");
    const current = h.spawned();
    const next = await launcher.start("main", true);
    expect(next?.state).toBe("queued");
    expect(h.spawned()).toBe(current);
    await expect(launcher.start("main", true)).rejects.toThrow();
    h.emit("close", 0);
    await settled();
    expect(h.spawned()).not.toBe(current);
    expect(h.appended.map(([, data]) => JSON.parse(data).state)).toEqual(["running", "queued", "finished", "running"]);
    expect(h.spawned()?.[0]).toContain(next?.series);
  });

  it("P129: ein zurückgezogenes Protokoll und ein Hub-Stopp verhindern den Nachstart", async () => {
    for (const stop of [false, true]) {
      const h = hub();
      const launcher = h.launcher();
      await launcher.start("main");
      const current = h.spawned();
      await launcher.start("main", true);
      if (stop) launcher.close();
      else h.files["/daten/evaluation/presets.json"] = "[]";
      h.emit("close", 0);
      await settled();
      expect(h.spawned()).toBe(current);
      if (!stop) expect(JSON.parse(h.appended.at(-1)![1]).state).toBe("failed");
    }
  });

  it("startet einen Lauf aus Uhr, Zufall und Umgebung der Deps und lässt währenddessen keinen zweiten zu", async () => {
    const h = hub();
    const launcher = h.launcher();
    expect(await launcher.start("main")).toEqual(launch);
    expect(h.appended).toEqual([[journal, line("running")]]);
    expect(h.spawned()).toEqual([[
      defaultRunsIo().evaluationRunnerPath(), "run", "--protocol", "/p/protocol.json", "--scratch", "/scratch", "--series", launch.series,
    ], {
      stdio: ["ignore", 3, 3, "ipc"],
      env: { PATH: "/bin", ANCIENTVOID_URL: "http://127.0.0.1:1/", ANCIENTVOID_TOKEN: "tok", ANCIENTVOID_EVAL_ENERGY_URL: "", ANCIENTVOID_EVAL_ENERGY_TOKEN: "" },
    }]);
    await expect(launcher.start("main")).rejects.toThrow("An evaluation is already running");
  });

  it.each([[0, "finished"], [2, "partial"], [1, "failed"], [null, "failed"]])("journalisiert Exit %s als %s und gibt den Launcher frei", async (code, state) => {
    const h = hub();
    const launcher = h.launcher();
    await launcher.start("main");
    h.emit("close", code);
    await settled();
    expect(h.appended).toEqual([[journal, line("running")], [journal, line(state)]]);
    expect(h.log).toEqual([]);
    expect(await launcher.start("unknown")).toBeNull();
  });

  it("meldet einen Runner, der nicht startet, und ein Journal, das sich nicht nachtragen lässt, über den Log-Port und räumt den Lauf auf", async () => {
    const h = hub(true);
    const launcher = h.launcher();
    await launcher.start("main");
    h.emit("error", new Error("spawn ENOENT"));
    h.emit("close", null);
    await settled();
    expect(h.log).toEqual([
      ["Evaluation process could not start", "spawn ENOENT"],
      ["Evaluation journal could not be updated", expect.any(Error)],
    ]);
    expect(await launcher.start("main")).toEqual({ ...launch, series: "eval-1700000000000-abcdef01" });
  });
});
