import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, readdirSync } from "node:fs";
import { readFile, readdir, stat } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { ACTION_OUTPUT_MAX_CHARS, SHELL_ACTION_ID, SHELL_TIMEOUT_MS, ActionDefinition, ActionParam, actionArgv, spawnArgv, type ActionRun, type EmittedEvent } from "@ancientvoid/contracts";

/** Read-only git actions every worktree has. */
export const BUILTIN_ACTIONS: ActionDefinition[] = [
  ActionDefinition.parse({ id: "git-status", label: "Git-Status", kind: "git", source: "Git", argv: ["git", "status", "--short", "--branch"], readOnly: true, timeoutMs: 30_000 }),
  ActionDefinition.parse({ id: "git-log", label: "Letzte Commits", kind: "git", source: "Git", argv: ["git", "log", "--oneline", "-n", "15"], readOnly: true, timeoutMs: 30_000 }),
  ActionDefinition.parse({ id: "git-diff-stat", label: "Änderungen (Statistik)", kind: "git", source: "Git", argv: ["git", "diff", "--stat", "HEAD"], readOnly: true, timeoutMs: 30_000 }),
];

/** Namen, die ein Skript-/Make-Ziel tragen darf — nie mit „-“ beginnen, sonst läse sie das Werkzeug als Option. */
const SAFE_NAME = /^[A-Za-z0-9_][\w:.@/-]{0,80}$/;

function slug(prefix: string, name: string): string {
  return `${prefix}-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")}`.slice(0, 41).replace(/-+$/, "");
}

/**
 * Befehle, die das Repo selbst deklariert: `package.json` scripts, `Makefile`-Ziele, `justfile`-Rezepte,
 * ausführbare Dateien in `scripts/` und `bin/` sowie pytest. Nichts wird geraten; jede Aktion läuft ohne
 * Shell als argv im Worktree.
 */
export async function detectedActions(root: string): Promise<ActionDefinition[]> {
  const out: ActionDefinition[] = [];
  const seen = new Set<string>();
  const add = (def: { id: string; label: string; kind: "test" | "tool"; source: string; argv: string[]; params?: ActionDefinition["params"] }) => {
    let id = def.id;
    for (let n = 2; seen.has(id); n++) id = `${def.id.slice(0, 38)}-${n}`;
    seen.add(id);
    // Werkzeug-Skripte können Server, Emulatoren oder Apps starten — dafür kein Zeitlimit, aber „Stoppen“.
    out.push(ActionDefinition.parse({ ...def, id, label: def.label.slice(0, 60), longRunning: def.kind === "tool" }));
  };
  const isTest = (name: string) => /^(test|spec|e2e|check|lint|typecheck|gate)/i.test(name);

  const pkg = await readFile(join(root, "package.json"), "utf8").then((t) => JSON.parse(t) as { scripts?: Record<string, string> }).catch(() => null);
  for (const name of Object.keys(pkg?.scripts ?? {})) {
    if (!SAFE_NAME.test(name)) continue;
    const argv = name === "test" ? ["npm", "test"] : ["npm", "run", name];
    add({ id: name === "test" ? "npm-test" : slug("npm", name), label: argv.join(" "), kind: isTest(name) ? "test" : "tool", source: "package.json", argv });
  }

  const makefile = await readFile(join(root, "Makefile"), "utf8").catch(() => "");
  for (const m of makefile.matchAll(/^([A-Za-z0-9_][\w.-]*):(?![=])/gm)) {
    if (m[1]!.startsWith(".")) continue;
    add({ id: slug("make", m[1]!), label: `make ${m[1]}`, kind: isTest(m[1]!) ? "test" : "tool", source: "Makefile", argv: ["make", m[1]!] });
  }

  const justfile = await readFile(join(root, "justfile"), "utf8").catch(() => readFile(join(root, "Justfile"), "utf8").catch(() => ""));
  for (const m of justfile.matchAll(/^([a-z][\w-]*)\s*:(?![=])/gm)) {
    add({ id: slug("just", m[1]!), label: `just ${m[1]}`, kind: isTest(m[1]!) ? "test" : "tool", source: "justfile", argv: ["just", m[1]!] });
  }

  for (const dir of ["scripts", "bin"]) {
    const names = await readdir(join(root, dir)).catch(() => [] as string[]);
    for (const name of names.sort().slice(0, 60)) {
      if (!SAFE_NAME.test(name)) continue;
      // stat folgt Symlinks nicht heraus aus dem Worktree: nur reguläre, ausführbare Dateien zählen.
      const info = await stat(join(root, dir, name)).catch(() => null);
      if (!info?.isFile() || (info.mode & 0o111) === 0) continue;
      add({ id: slug(dir, name), label: `${dir}/${name}`, kind: isTest(name) ? "test" : "tool", source: `${dir}/`, argv: [`./${dir}/${name}`] });
    }
  }

  const pyproject = await readFile(join(root, "pyproject.toml"), "utf8").catch(() => "");
  const pytestIni = await readFile(join(root, "pytest.ini"), "utf8").then(() => true, () => false);
  if (pytestIni || pyproject.includes("[tool.pytest")) {
    add({
      id: "pytest",
      label: "pytest",
      kind: "test",
      source: "pytest",
      argv: ["python3", "-m", "pytest", "-q", "{path}"],
      params: { path: ActionParam.parse({ description: "Test-Datei oder -Ordner (optional)", optional: true }) },
    });
  }
  return out;
}

/**
 * Variablen, mit denen ein vom Hub gestartetes Programm ein Fenster auf dem Desktop dieses Rechners öffnen kann
 * (Browser, Emulator, Electron, `docker`-GUIs). Ein Hub unter systemd --user oder im Terminal ohne Sitzung trägt sie
 * oft nicht; fehlende Werte werden aus dem Laufzeitverzeichnis der Sitzung erschlossen, vorhandene nie überschrieben.
 */
export function desktopEnv(base: NodeJS.ProcessEnv, dirs: { runtime?: string; x11?: string } = {}): Record<string, string> {
  const add: Record<string, string> = {};
  const uid = process.getuid?.();
  const runtime = base.XDG_RUNTIME_DIR ?? dirs.runtime ?? (uid !== undefined ? `/run/user/${uid}` : undefined);
  if (runtime && existsSync(runtime)) {
    if (!base.XDG_RUNTIME_DIR) add.XDG_RUNTIME_DIR = runtime;
    if (!base.WAYLAND_DISPLAY) {
      const socket = readdirSync(runtime).filter((n) => /^wayland-\d+$/.test(n)).sort()[0];
      if (socket) add.WAYLAND_DISPLAY = socket;
    }
    if (!base.DBUS_SESSION_BUS_ADDRESS && existsSync(join(runtime, "bus"))) add.DBUS_SESSION_BUS_ADDRESS = `unix:path=${join(runtime, "bus")}`;
  }
  if (!base.DISPLAY) {
    const x11 = dirs.x11 ?? "/tmp/.X11-unix";
    const sock = existsSync(x11) ? readdirSync(x11).filter((n) => /^X\d+$/.test(n)).sort()[0] : undefined;
    if (sock) add.DISPLAY = `:${sock.slice(1)}`;
  }
  return add;
}

export interface ActionRunnerDeps {
  /** Timeline events for the session (only live sessions take them). */
  record: (sessionId: string, events: EmittedEvent[]) => Promise<unknown>;
  now?: () => Date;
  /** Zeitlimit eines getippten Befehls (EPIC-P126); Tests geben es kurz. */
  shellTimeoutMs?: number;
}

const EVENT_OUTPUT_JSON = 3000;

/** The end of the output that fits into an event: ≤ 3000 chars as JSON
 * (escaped newlines and control characters count), K5. */
function eventTail(output: string): string {
  let tail = output;
  while (JSON.stringify(tail).length > EVENT_OUTPUT_JSON) tail = tail.slice(Math.ceil(tail.length / 4));
  return tail === output ? output : `…${tail}`;
}
const RUNS_PER_SESSION = 20;
const MAX_PARALLEL = 4;
const STOP_GRACE_MS = 5000;
/** Frist beim Hub-Stopp zwischen SIGTERM und SIGKILL — länger hält ein Befehl den Neustart nicht auf. */
const SHUTDOWN_GRACE_MS = 3000;

/** Ein Lauf mit Prozess: was „Stoppen“ und der Hub-Stopp dafür brauchen. */
interface Running {
  sessionId: string;
  stop(): void;
  kill(): void;
  /** Lebt noch ein Mitglied der Prozessgruppe — auch wenn der Anführer schon weg ist. */
  alive(): boolean;
  /** Erfüllt, sobald das Ergebnis im Ereignisstrom steht. */
  ended: Promise<void>;
}

/**
 * T7.6: runs a registered action in a session's worktree — argv without a
 * shell, one at a time per session, with a timeout that ends the whole
 * process group. The output tail stays on the run; the timeline gets a
 * tool_use/tool_result pair (≤ 4 KB, K5).
 */
export class ActionRunner {
  private readonly deps: ActionRunnerDeps;
  private readonly runs = new Map<string, ActionRun[]>();
  private readonly running = new Map<string, Running>();
  private closed = false;

  constructor(deps: ActionRunnerDeps) {
    this.deps = deps;
  }

  list(sessionId: string): ActionRun[] {
    return [...(this.runs.get(sessionId) ?? [])].reverse();
  }

  get(sessionId: string, runId: string): ActionRun | undefined {
    return this.runs.get(sessionId)?.find((r) => r.id === runId);
  }

  /** Beendet einen laufenden Befehl samt Kindprozessen; false, wenn er nicht (mehr) läuft. */
  stop(sessionId: string, runId: string): boolean {
    const run = this.get(sessionId, runId);
    const entry = this.running.get(runId);
    if (run?.status !== "running" || !entry) return false;
    entry.stop();
    return true;
  }

  /**
   * Hub-Stopp: beendet jeden laufenden Befehl samt Prozessgruppe und nimmt keine neuen mehr an.
   * Ein beendeter Hub kann sie weder zeigen noch stoppen — sie liefen verwaist weiter (BUG-0494).
   */
  async stopAll(graceMs: number = SHUTDOWN_GRACE_MS): Promise<void> {
    this.closed = true;
    await this.end([...this.running.values()], graceMs);
  }

  /** Dasselbe für eine archivierte oder gelöschte Session — dort erreicht „Stoppen“ niemand mehr. */
  async stopSession(sessionId: string, graceMs: number = SHUTDOWN_GRACE_MS): Promise<void> {
    await this.end([...this.running.values()].filter((entry) => entry.sessionId === sessionId), graceMs);
  }

  private async end(all: Running[], graceMs: number): Promise<void> {
    for (const entry of all) entry.stop();
    const deadline = Date.now() + graceMs;
    while (all.some((entry) => entry.alive()) && Date.now() < deadline) await delay(20);
    for (const entry of all) entry.kill();
    // Ein Enkel außerhalb der Gruppe kann die Ausgabe offen halten — darauf wartet der Stopp nicht.
    await Promise.race([Promise.all(all.map((entry) => entry.ended)), delay(1000)]);
  }

  /** CI=1 nur für Tests/Git: Werkzeuge, die einen Browser oder ein Fenster öffnen sollen, brauchen die Desktop-Variablen statt CI. */
  private envFor(def: ActionDefinition): NodeJS.ProcessEnv {
    const env: NodeJS.ProcessEnv = { ...process.env, FORCE_COLOR: "0" };
    if (def.kind !== "tool") env.CI = "1";
    return def.longRunning || def.kind === "tool" ? { ...env, ...desktopEnv(env) } : env;
  }

  /** Starts the action; resolves with the run once it has started. */
  async start(sessionId: string, workdir: string, def: ActionDefinition, params: Record<string, string | undefined>, actor: string | null): Promise<ActionRun> {
    return this.launch(sessionId, workdir, def, actionArgv(def, params), actor);
  }

  /**
   * EPIC-P126 (ADR-0168): ein Befehl, den ein Mensch im Chat getippt und gesendet hat —
   * `sh -lc` im Arbeitsordner, mit allem, was ein registrierter Lauf auch hat (Processgruppe,
   * Zeitlimit, Ausgabegrenze, Stopp, Ereignisse). Freier Text mit Absicht: Die Musterprüfung
   * von `actionArgv` gilt den Parametern registrierter Aktionen, nicht diesem einen Weg.
   * Die Route davor lässt nur einen Menschen durch.
   */
  async startShell(sessionId: string, workdir: string, command: string, actor: string | null): Promise<ActionRun> {
    const def = ActionDefinition.parse({
      id: SHELL_ACTION_ID,
      label: "Befehl",
      kind: "tool",
      source: "Chat",
      argv: ["/bin/sh", "-lc", command],
      timeoutMs: this.deps.shellTimeoutMs ?? SHELL_TIMEOUT_MS,
    });
    return this.launch(sessionId, workdir, def, def.argv, actor);
  }

  private async launch(sessionId: string, workdir: string, def: ActionDefinition, argv: string[], actor: string | null): Promise<ActionRun> {
    const assertOpen = () => {
      if (this.closed) throw new Error("Der Hub beendet sich — den Befehl nach dem Neustart erneut senden.");
    };
    assertOpen();
    const active = this.list(sessionId).filter((r) => r.status === "running");
    if (active.some((r) => r.actionId === def.id)) throw new Error(`„${def.label}“ läuft schon — erst stoppen oder abwarten.`);
    if (active.length >= MAX_PARALLEL) throw new Error(`In dieser Session laufen schon ${MAX_PARALLEL} Befehle — erst einen stoppen.`);
    const shell = def.id === SHELL_ACTION_ID;
    const name = shell ? SHELL_ACTION_ID : `aktion:${def.id}`;
    // Was der Mensch getippt hat, steht wörtlich im Ereignis — nie gedeutet, nie ergänzt.
    const input = shell ? { command: argv[2], actor } : { argv, kind: def.kind, actor };
    const line = shell ? `! ${String(argv[2]).replace(/\s+/g, " ")}` : `${def.label}: ${argv.join(" ")}`;
    const now = this.deps.now ?? (() => new Date());
    const run: ActionRun = {
      id: randomUUID(),
      sessionId,
      actionId: def.id,
      argv,
      status: "running",
      exitCode: null,
      startedAt: now().toISOString(),
      endedAt: null,
      actor,
      output: "",
      outputTruncated: false,
    };
    const list = this.runs.get(sessionId) ?? [];
    list.push(run);
    if (list.length > RUNS_PER_SESSION) list.splice(0, list.length - RUNS_PER_SESSION);
    this.runs.set(sessionId, list);
    const recorded = await this.deps.record(sessionId, [
      { type: "tool_use", summary: line.slice(0, 200), payload: { id: run.id, name, input, kind: shell ? "shell.run" : "action.run" } }
    ]);
    // EPIC-P126: ohne Ereignisstrom (Session nicht geöffnet) liefe ein getippter Befehl unprotokolliert
    // und im Projektordner statt im Worktree — dann läuft er gar nicht.
    if (shell && recorded === false) {
      list.splice(list.indexOf(run), 1);
      throw new Error("Die Session ist nicht geöffnet — erst fortsetzen, dann den Befehl senden.");
    }

    // Der Stopp kann während `record` begonnen haben: dann startet nichts mehr.
    if (this.closed) list.splice(list.indexOf(run), 1);
    assertOpen();

    const start = spawnArgv(argv[0]!, argv.slice(1));
    const child = spawn(start.file, start.args, { cwd: workdir, detached: true, stdio: ["ignore", "pipe", "pipe"], env: this.envFor(def), ...(start.shell ? { shell: true } : {}) });
    const append = (chunk: Buffer) => {
      run.output += chunk.toString("utf8");
      if (run.output.length > ACTION_OUTPUT_MAX_CHARS) {
        run.output = run.output.slice(-ACTION_OUTPUT_MAX_CHARS);
        run.outputTruncated = true;
      }
    };
    child.stdout.on("data", append);
    child.stderr.on("data", append);
    let timedOut = false;
    let stopped = false;
    const signal = (sig: NodeJS.Signals) => {
      try {
        process.kill(-child.pid!, sig);
      } catch {
        child.kill(sig);
      }
    };
    const timer = def.longRunning
      ? undefined
      : setTimeout(() => {
          timedOut = true;
          signal("SIGKILL");
        }, def.timeoutMs);
    timer?.unref();
    let recordedEnd: () => void;
    const ended = new Promise<void>((resolve) => (recordedEnd = resolve));
    this.running.set(run.id, {
      sessionId,
      // Stoppen: erst höflich (SIGTERM an die ganze Gruppe — `docker compose up` räumt dabei auf), dann hart.
      stop: () => {
        stopped = true;
        signal("SIGTERM");
        setTimeout(() => run.status === "running" && signal("SIGKILL"), STOP_GRACE_MS).unref();
      },
      kill: () => signal("SIGKILL"),
      alive: () => {
        try {
          return process.kill(-child.pid!, 0);
        } catch {
          return false;
        }
      },
      ended,
    });
    const finish = (code: number | null, error?: string) => {
      clearTimeout(timer);
      if (run.status !== "running") return;
      if (error) append(Buffer.from(`\n${error}\n`));
      run.exitCode = code;
      run.status = timedOut ? "timeout" : stopped ? "stopped" : code === 0 ? "succeeded" : "failed";
      run.endedAt = now().toISOString();
      const tail = eventTail(run.output);
      const label = run.status === "succeeded" ? "erfolgreich" : run.status === "stopped" ? "gestoppt" : run.status === "timeout" ? `abgebrochen nach ${Math.round(def.timeoutMs / 1000)} s` : `fehlgeschlagen (Code ${code ?? "?"})`;
      void this.deps
        .record(sessionId, [
          { type: "tool_result", summary: `${def.label}: ${label}`.slice(0, 200), payload: { toolUseId: run.id, name, isError: run.status !== "succeeded", content: tail, kind: shell ? "shell.result" : "action.result", status: run.status, exitCode: code } },
        ])
        .catch(() => undefined)
        .then(() => {
          this.running.delete(run.id);
          recordedEnd();
        });
    };
    child.on("error", (err) => finish(null, err.message));
    child.on("close", (code) => finish(code));
    return run;
  }
}
