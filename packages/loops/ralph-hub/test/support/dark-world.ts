import { execFileSync, spawn } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeRecordingContext, waitFor, type RecordingContext } from "@ancientvoid/adapter-testkit";
import type { LoopDarkBranch, LoopDarkGate, LoopDarkLimits, LoopDarkOutcome, LoopDarkPrevious, LoopSessionStarter, WorkerProcess } from "@ancientvoid/contracts";
import { createLoopConnector } from "../../src/index.ts";

/**
 * EPIC-P91 (ADR-0129): die Welt eines Dark-Laufs ohne Netz — echtes git gegen
 * ein lokales Bare-Repo, `gh` und Agent als Attrappen, die Hub-Bremsen als
 * Aufzeichnung. Kein Push und kein Merge verlassen das Temp-Verzeichnis.
 */
const LIMITS: LoopDarkLimits = { baseBranch: "main", requiredChecks: ["verify"], maxDiffLines: 100, ciTimeoutMs: 3_000, reviewTimeoutMs: 8_000, maxRepairs: 0 };
export const check = (conclusion: string | null, name = "verify") => ({ __typename: "CheckRun", name, status: conclusion === null ? "IN_PROGRESS" : "COMPLETED", conclusion });

/** Echter Prozess wie der ProcessRunner des Hubs: Env über der Prozess-Env, cwd = Workdir. */
function realSpawn(cwd: string, argv: string[], env: Record<string, string> = {}): WorkerProcess {
  const proc = spawn(argv[0]!, argv.slice(1), { cwd, env: { ...process.env, ...env }, stdio: ["pipe", "pipe", "pipe"] });
  const exit = new Promise<{ code: number | null }>((resolve) => proc.on("close", (code) => resolve({ code })));
  return {
    ...(proc.pid !== undefined ? { pid: proc.pid } : {}),
    onStdout: (cb) => void proc.stdout.on("data", (d: Buffer) => cb(d.toString())),
    onStderr: (cb) => void proc.stderr.on("data", (d: Buffer) => cb(d.toString())),
    onExit: (cb) => void exit.then((e) => cb(e.code)),
    write: () => undefined,
    kill: async (signal) => void proc.kill(signal ?? "SIGTERM"),
    exited: () => exit,
  };
}

export class DarkWorld {
  readonly root = mkdtempSync(join(tmpdir(), "ancientvoid-dark-"));
  readonly dir = join(this.root, "project");
  readonly origin = join(this.root, "origin.git");
  readonly ghState = join(this.root, "gh-state.json");
  readonly control = join(this.root, "control.json");
  readonly agentLog = join(this.root, "agent.log");
  private readonly ghBin = join(this.root, "fake-gh");
  readonly baseSha: string;

  /** Aufzeichnung der Hub-Bremsen; `off`/`refuseMerge` stellt der Test. */
  readonly gateLog: string[] = [];
  readonly outcomes: LoopDarkOutcome[] = [];
  readonly reviewSpecs: Array<Record<string, string>> = [];
  limits: LoopDarkLimits = { ...LIMITS };
  off: string | null = null;
  refuseMerge: string | null = null;
  authorized = false;
  /** Was der Lauf dem Hub über seinen Branch gemeldet hat; `previous` nennt der Test bei der Zulassung. */
  readonly branches: LoopDarkBranch[] = [];
  previous: LoopDarkPrevious | undefined;
  /** Prompts aller Agenten-Züge (Arbeit und Review). */
  readonly prompts: string[] = [];
  /** Env der Agenten-Züge (pstack: CLAUDE_CODE_PLUGIN_DIRS). */
  readonly agentEnvs: Array<Record<string, string>> = [];
  /** ADR-0129 §7: Claude-Code-Harness-Baum für Profil pstack; Tests setzen die Fixture. */
  pstackDir = "";

  constructor() {
    this.git(this.root, "init", "-q", "--bare", "-b", "main", this.origin);
    this.git(this.root, "clone", "-q", this.origin, this.dir);
    for (const [key, value] of [["user.email", "dark@test"], ["user.name", "dark"], ["commit.gpgsign", "false"], ["core.hooksPath", "/dev/null"]] as const) this.git(this.dir, "config", key, value);
    mkdirSync(join(this.dir, "epics"));
    writeFileSync(join(this.dir, "epics", "EPIC-X-beispiel.md"), "# EPIC-X\n\n**Status:** freigegeben\n\n## Aufgaben\n\n- [ ] **T1.1** Erste\n\n## Akzeptanzkriterien\n\n- Erste tut etwas.\n");
    writeFileSync(join(this.dir, "src-konflikt.txt"), "start\n");
    writeFileSync(join(this.dir, "package.json"), `${JSON.stringify({ name: "p", scripts: { test: "vitest run", "check:knip": "knip", build: "tsc" } }, null, 2)}\n`);
    mkdirSync(join(this.dir, "test"));
    writeFileSync(join(this.dir, "test", "basis.test.ts"), "expect(1).toBe(1);\nexpect(2).toBe(2);\n");
    writeFileSync(join(this.dir, "test", "büro.test.ts"), "expect(1).toBe(1);\nexpect(2).toBe(2);\n");
    this.git(this.dir, "checkout", "-q", "-b", "main");
    this.git(this.dir, "add", "-A");
    this.git(this.dir, "commit", "-q", "-m", "start");
    this.git(this.dir, "push", "-q", "origin", "main");
    this.baseSha = this.git(this.dir, "rev-parse", "HEAD");
    this.setGh({ origin: this.origin, prs: [], checks: [check("SUCCESS")], merge: "merge", viewFailures: 0 });
    this.behave({});
    const script = new URL("./fake-gh.mjs", import.meta.url).pathname;
    writeFileSync(this.ghBin, `#!/bin/sh\nexec '${process.execPath}' '${script}' '${this.ghState}' "$@"\n`);
    chmodSync(this.ghBin, 0o755);
  }

  /** Ein festgelegtes Ziel auf der Basis (Startvertrag): Bug-Datei mit Auftrag, ohne Aufgaben — der Agent plant. */
  defineBug(id = "BUG-0008", text = "Der Export fehlt."): void {
    mkdirSync(join(this.dir, "bugs"), { recursive: true });
    writeFileSync(join(this.dir, "bugs", `${id.toLowerCase()}-ziel.md`), `---\nid: ${id}\nstatus: open\n---\n\n# ${id}\n\n## Erwartet\n\n${text}\n\n## Repro\n\n1. Export aufrufen.\n`);
    this.git(this.dir, "add", "-A");
    this.git(this.dir, "commit", "-q", "-m", "bug");
    this.git(this.dir, "push", "-q", "origin", "main");
  }

  git(cwd: string, ...args: string[]): string {
    return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  }

  behave(behaviour: { work?: string; review?: string; exit?: number; lines?: number; shared?: boolean }): void {
    writeFileSync(this.control, JSON.stringify({ ...behaviour, log: this.agentLog }));
  }

  gh(): { prs: Array<{ number: number; state: string; head: string; base: string; headRefOid: string; autoMergeRequest: unknown }>; [k: string]: unknown } {
    return JSON.parse(readFileSync(this.ghState, "utf8"));
  }

  setGh(patch: Record<string, unknown>): void {
    const current = existsSync(this.ghState) ? this.gh() : {};
    writeFileSync(this.ghState, JSON.stringify({ ...current, ...patch }));
  }

  /** Alle Aufrufe des Connectors an `gh`, z. B. „pr create“. */
  ghCalls(prefix = ""): string[] {
    const file = `${this.ghState}.calls`;
    if (!existsSync(file)) return [];
    return readFileSync(file, "utf8").trim().split("\n").map((l) => (JSON.parse(l) as string[]).join(" ")).filter((c) => c.startsWith(prefix));
  }

  agentRuns(): string {
    return existsSync(this.agentLog) ? readFileSync(this.agentLog, "utf8") : "";
  }

  remoteHead(branch: string): string | null {
    try {
      return this.git(this.origin, "rev-parse", "--verify", "--quiet", `refs/heads/${branch}`);
    } catch {
      return null;
    }
  }

  gate(): LoopDarkGate {
    const verdict = () => (this.off ? { ok: false as const, reason: this.off, mergeAuthorized: this.authorized } : { ok: true as const, limits: this.limits, mergeAuthorized: this.authorized });
    return {
      admit: async (run) => {
        this.gateLog.push(`admit ${run.target}`);
        const answer = verdict();
        return answer.ok && this.previous ? { ...answer, previous: this.previous } : answer;
      },
      record: (state) => void this.branches.push(structuredClone(state)),
      check: async () => verdict(),
      authorizeMerge: async () => {
        this.gateLog.push(`authorizeMerge nach ${this.ghCalls("pr merge").length} Merge-Aufrufen`);
        if (this.refuseMerge) return { ok: false, reason: this.refuseMerge, mergeAuthorized: false };
        if (!this.off) this.authorized = true;
        return verdict();
      },
      settle: (outcome) => void this.outcomes.push(outcome),
    };
  }

  context(sessionId = "dark-session"): RecordingContext {
    const ctx = makeRecordingContext({
      sessionId,
      workdir: this.dir,
      spawnWorker: async (argv, opts) => {
        if (ctx.signal.aborted) throw new Error("Session-Kontext beendet");
        ctx.spawned.push(argv);
        // Nur Agenten-Züge: der Connector startet auch git und gh über spawnWorker.
        const prompt = argv.find((a) => a.startsWith("Du "));
        if (prompt) {
          this.prompts.push(prompt);
          this.agentEnvs.push(opts?.env ?? {});
        }
        return realSpawn(this.dir, argv, opts?.env);
      },
    });
    return ctx;
  }

  connector() {
    return createLoopConnector({ stateDir: ".ralph", turnTimeoutMs: 10_000, maxTurns: 3, ciPollMs: 20, ghCommand: this.ghBin, ...(this.pstackDir ? { pstackDir: this.pstackDir } : {}) });
  }

  command(): string {
    return `${process.execPath} ${new URL("./fake-dark-agent.mjs", import.meta.url).pathname} ${this.control} {prompt}`;
  }

  async start(opts: { mode?: string; resume?: unknown; review?: boolean; gate?: LoopDarkGate | null; sessionId?: string; options?: Record<string, string>; goal?: string } = {}) {
    const connector = this.connector();
    const ctx = this.context(opts.sessionId);
    const abort = new AbortController();
    ctx.signal = abort.signal;
    const cursors: Array<Record<string, unknown>> = [];
    const startSession: LoopSessionStarter = async (spec) => {
      this.reviewSpecs.push({ ...spec.options, mode: spec.mode ?? "" });
      const reviewCtx = this.context(`review-${this.reviewSpecs.length}`);
      await this.connector().start(spec, reviewCtx, { resume: null, saveCursor: () => undefined });
      return { sessionId: reviewCtx.sessionId };
    };
    const gate = opts.gate === undefined ? this.gate() : opts.gate;
    const mode = opts.mode ?? "dark";
    const handle = await connector.start(
      { project: this.dir, ...(opts.goal ? { goal: opts.goal } : {}), mode, options: { target: "EPIC-X", defined: "true", command: this.command(), ...opts.options } },
      ctx,
      {
        resume: opts.resume ?? null,
        saveCursor: (c) => void cursors.push(structuredClone(c) as Record<string, unknown>),
        ...(opts.review === false ? {} : { startSession }),
        ...(gate ? { dark: gate } : {}),
      },
    );
    const payloads = (kind: string) => ctx.events.filter((e) => e.payload?.kind === kind).map((e) => e.payload as Record<string, unknown>);
    return {
      connector,
      ctx,
      handle,
      cursors,
      payloads,
      abort,
      /** Wartet auf das Endergebnis des Laufs (das `loop.notify` mit Betriebsart dark). */
      end: async (timeoutMs = 12_000) => {
        await waitFor(() => payloads("loop.notify").some((p) => p.mode === "dark"), timeoutMs);
        return payloads("loop.notify").find((p) => p.mode === "dark")!;
      },
    };
  }
}
