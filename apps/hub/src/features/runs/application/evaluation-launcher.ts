/**
 * EPIC-P112 T112.142: Eval-Launcher — Presets, Journale und der Messlauf-Runner über RunsIo.
 * Umgebung, Uhr, Zufall und Fehlerkanal kommen aus den Deps; die Composition bindet sie.
 */
import { z } from "zod";
import type { EvalLaunch, EvalLaunchList } from "@ancientvoid/contracts";
import { exitState, isSafeOrigin, journalState, seriesName } from "../domain/evaluation-launch.ts";
import type { RunsLauncher } from "./api.ts";
import type { Clock, Ids, RunsChild, RunsIo, RunsLog } from "./ports.ts";

const id = z.string().regex(/^[a-z0-9][a-z0-9._-]{0,47}$/);
const safeOrigin = z.url().refine(isSafeOrigin);
const file = z.string().min(1).max(4096);
const presetsSchema = z.array(z.strictObject({
  id, label: z.string().min(1).max(120), repo: file, protocol: file, scratch: file,
  corpus: file.optional(),
  origin: safeOrigin, tokenFile: file,
  energy: z.strictObject({ origin: safeOrigin, tokenFile: file }).optional(),
})).max(50).refine((presets) => new Set(presets.map((preset) => preset.id)).size === presets.length, "duplicate evaluation preset");

const launchSchema = z.object({
  series: z.string().regex(/^eval-\d+-[a-f0-9]{8}$/),
  preset: id,
  repo: z.string(),
  startedAt: z.iso.datetime(),
  state: z.enum(["queued", "running", "finished", "partial", "failed", "interrupted"]),
});
const interruption = z.object({
  key: z.string().regex(/^[a-z0-9._-]+\/[a-z0-9._-]+\/[1-9][0-9]*$/).max(250),
  cause: z.enum(["timeout", "approval", "infrastructure"]),
});

async function interruptions(io: RunsIo, scratch: string, series: string): Promise<NonNullable<EvalLaunch["interruptions"]>> {
  const files = await Promise.all(["aborted.jsonl", "invalid.jsonl"].map(async (name) => {
    try {
      return await io.readFileUtf8(io.join(scratch, series, name));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return "";
      throw error;
    }
  }));
  return files.flatMap((file) => file.split("\n").slice(0, -1).flatMap((line) => {
    const entry = interruption.safeParse(JSON.parse(line));
    return entry.success ? [entry.data] : [];
  })).slice(-30);
}

export interface EvaluationLauncherDeps {
  /** Datenverzeichnis des Hubs — Presets, Journale und Logs liegen unter `<dataDir>/evaluation`. */
  dataDir: string;
  /** Datei- und Prozess-I/O dieser Instanz. */
  io: RunsIo;
  /** Umgebung des Messlauf-Runners; der Launcher ergänzt sie um Ursprung und Token des Presets. */
  env: NodeJS.ProcessEnv;
  clock: Clock;
  ids: Ids;
  log: RunsLog;
}

/** Ein Launcher je Hub-Instanz: der Kindprozess, der aktive Lauf und der Start-Schutz leben im Aufruf, nie im Modul. */
export function createEvaluationLauncher(deps: EvaluationLauncherDeps): RunsLauncher {
  const { dataDir, io, env, clock, ids, log } = deps;
  const directory = io.join(dataDir, "evaluation");
  let child: RunsChild | null = null;
  let active: string | null = null;
  let starting = false;
  let closed = false;
  type Waiting = { launch: EvalLaunch; config: string };
  let waiting: Waiting | undefined;

  async function configured() {
    try {
      return presetsSchema.parse(JSON.parse(await io.readFileUtf8(io.join(directory, "presets.json"))));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw error;
    }
  }

  async function list(): Promise<EvalLaunchList> {
    const configuredPresets = await configured();
    const presets = configuredPresets.map(({ id, label, repo }) => ({ id, label, repo }));
    let files: string[];
    try {
      files = await io.readdir(directory);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return { presets, runs: [] };
      throw error;
    }
    const journals = await Promise.all(files.filter((name) => /^run-[a-z0-9.-]+\.jsonl$/.test(name)).sort().slice(-30).map(async (name) => {
      const raw = await io.readFileUtf8(io.join(directory, name));
      const entries = raw.split("\n").slice(0, -1);
      if (entries.length === 0) return null;
      const launch = launchSchema.parse(JSON.parse(entries.at(-1)!));
      const run = { ...launch, state: journalState(launch.state, launch.series, active, waiting?.launch.series) };
      const preset = configuredPresets.find(({ id }) => id === launch.preset);
      return preset ? { ...run, interruptions: await interruptions(io, preset.scratch, launch.series) } : run;
    }));
    return { presets, runs: journals.filter((entry) => entry !== null) };
  }

  function drain() {
    if (closed || starting || active || !waiting) return;
    const next = waiting;
    void begin(next.launch.preset, false, next).catch(async (error: unknown) => {
      log("Queued evaluation could not start", error);
      const journal = io.join(directory, `run-${next.launch.series}.jsonl`);
      await io.appendFile(journal, JSON.stringify({ ...next.launch, state: "failed" }) + "\n", { flush: true })
        .catch((cause: unknown) => log("Evaluation journal could not be updated", cause));
    });
  }

  async function begin(presetId: string, enqueue = false, pending?: Waiting): Promise<EvalLaunch | null> {
    if (closed || starting || (!pending && (waiting || (active && !enqueue)))) throw new Error("An evaluation is already running");
    starting = true;
    try {
      const preset = (await configured()).find((entry) => entry.id === presetId);
      if (pending && JSON.stringify(preset) !== pending.config) throw new Error("Evaluation preset changed");
      if (!preset) return null;
      const series = pending?.launch.series ?? seriesName(clock.nowMs(), ids.newId());
      const journal = io.join(directory, `run-${series}.jsonl`);
      const launch: EvalLaunch = { series, preset: preset.id, repo: preset.repo, startedAt: clock.nowIso(), state: active ? "queued" : "running" };
      if (active) {
        // Erst beim tatsächlichen Start werden Protokoll und Berechtigungen geprüft.
        await io.appendFile(journal, JSON.stringify(launch) + "\n", { mode: 0o600, flush: true });
        waiting = { launch, config: JSON.stringify(preset) };
        return launch;
      }
      const protocol = JSON.parse(await io.readFileUtf8(preset.protocol)) as { repoScan?: { repo?: string } };
      if (protocol.repoScan?.repo !== preset.repo) throw new Error("Repository differs from the registered scan protocol");
      const [token, energyToken] = await Promise.all([
        io.readFileUtf8(preset.tokenFile),
        preset.energy && io.readFileUtf8(preset.energy.tokenFile),
      ]);
      if (!token.trim() || (preset.energy && !energyToken?.trim())) throw new Error("Benchmark credentials are missing");
      await io.mkdir(directory, { recursive: true, mode: 0o700 });
      const logFile = await io.openExclusive(io.join(directory, `${series}.log`), 0o600);
      try {
        await io.appendFile(journal, JSON.stringify(launch) + "\n", { mode: 0o600, flush: true });
        if (closed) throw new Error("Launcher closed");
        active = series;
        const args = [io.evaluationRunnerPath(), "run", "--protocol", preset.protocol, "--scratch", preset.scratch, "--series", series];
        if (preset.corpus) args.push("--corpus", preset.corpus);
        child = io.spawnNode(args, {
          stdio: ["ignore", logFile.fd, logFile.fd, "ipc"],
          env: {
            ...env,
            ANCIENTVOID_URL: preset.origin,
            ANCIENTVOID_TOKEN: token.trim(),
            ANCIENTVOID_EVAL_ENERGY_URL: preset.energy?.origin ?? "",
            ANCIENTVOID_EVAL_ENERGY_TOKEN: energyToken?.trim() ?? "",
          },
        });
        child.once("error", (error) => log("Evaluation process could not start", error.message));
        child.once("close", (code) => {
          const state = exitState(code);
          void io.appendFile(journal, JSON.stringify({ ...launch, state }) + "\n", { flush: true })
            .catch((error: unknown) => log("Evaluation journal could not be updated", error))
            .finally(() => { active = null; child = null; drain(); });
        });
      } catch (error) {
        active = null;
        throw error;
      } finally {
        await logFile.close();
      }
      return launch;
    } finally {
      if (pending) waiting = undefined;
      starting = false;
      drain();
    }
  }

  function close(): void {
    closed = true;
    waiting = undefined;
    if (child?.connected) child.disconnect();
  }

  return { list, start: (id, enqueue) => begin(id, enqueue), close };
}
