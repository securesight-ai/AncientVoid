import { z } from "zod";
import type { EvalLaunch } from "@ancientvoid/contracts";
import { runsIo } from "../application/io-defaults.ts";
import type { RunsChild, RunsIo } from "../application/ports.ts";

const id = z.string().regex(/^[a-z0-9][a-z0-9._-]{0,47}$/);
const safeOrigin = z.url().refine((value) => {
  const url = new URL(value);
  return url.protocol === "http:" && ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)
    && url.pathname === "/" && !url.username && !url.password && !url.search && !url.hash;
});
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
  state: z.enum(["running", "finished", "partial", "failed", "interrupted"]),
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

/**
 * EPIC-P112 T112.35: Eval-Launcher über RunsIo (kein node:* in presentation).
 */
export class EvaluationLauncher {
  private readonly directory: string;
  private readonly io: RunsIo;
  private child: RunsChild | null = null;
  private active: string | null = null;
  private starting = false;

  constructor(privateDataDir: string, io: RunsIo = runsIo()) {
    this.io = io;
    this.directory = io.join(privateDataDir, "evaluation");
  }

  private async configured() {
    try {
      return presetsSchema.parse(JSON.parse(await this.io.readFileUtf8(this.io.join(this.directory, "presets.json"))));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw error;
    }
  }

  async list() {
    const configured = await this.configured();
    const presets = configured.map(({ id, label, repo }) => ({ id, label, repo }));
    let files: string[];
    try {
      files = await this.io.readdir(this.directory);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return { presets, runs: [] };
      throw error;
    }
    const journals = await Promise.all(files.filter((name) => /^run-[a-z0-9.-]+\.jsonl$/.test(name)).sort().slice(-30).map(async (name) => {
      const raw = await this.io.readFileUtf8(this.io.join(this.directory, name));
      const entries = raw.split("\n").slice(0, -1);
      if (entries.length === 0) return null;
      const launch = launchSchema.parse(JSON.parse(entries.at(-1)!));
      if (launch.state === "running" && launch.series !== this.active) launch.state = "interrupted";
      const preset = configured.find(({ id }) => id === launch.preset);
      return preset ? { ...launch, interruptions: await interruptions(this.io, preset.scratch, launch.series) } : launch;
    }));
    return { presets, runs: journals.filter((entry) => entry !== null) };
  }

  async start(presetId: string): Promise<EvalLaunch | null> {
    if (this.starting || this.active !== null) throw new Error("An evaluation is already running");
    this.starting = true;
    try {
      const preset = (await this.configured()).find((entry) => entry.id === presetId);
      if (!preset) return null;
      const protocol = JSON.parse(await this.io.readFileUtf8(preset.protocol)) as { repoScan?: { repo?: string } };
      if (protocol.repoScan?.repo !== preset.repo) throw new Error("Repository differs from the registered scan protocol");
      const [token, energyToken] = await Promise.all([
        this.io.readFileUtf8(preset.tokenFile),
        preset.energy && this.io.readFileUtf8(preset.energy.tokenFile),
      ]);
      if (!token.trim() || (preset.energy && !energyToken?.trim())) throw new Error("Benchmark credentials are missing");
      await this.io.mkdir(this.directory, { recursive: true, mode: 0o700 });
      const startedAt = new Date().toISOString();
      const series = `eval-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
      const journal = this.io.join(this.directory, `run-${series}.jsonl`);
      const launch: EvalLaunch = { series, preset: preset.id, repo: preset.repo, startedAt, state: "running" };
      const log = await this.io.openExclusive(this.io.join(this.directory, `${series}.log`), 0o600);
      try {
        await this.io.appendFile(journal, JSON.stringify(launch) + "\n", { mode: 0o600, flush: true });
        this.active = series;
        const args = [this.io.evaluationRunnerPath(), "run", "--protocol", preset.protocol, "--scratch", preset.scratch, "--series", series];
        if (preset.corpus) args.push("--corpus", preset.corpus);
        this.child = this.io.spawnNode(args, {
          stdio: ["ignore", log.fd, log.fd, "ipc"],
          env: {
            ...process.env,
            ANCIENTVOID_URL: preset.origin,
            ANCIENTVOID_TOKEN: token.trim(),
            ANCIENTVOID_EVAL_ENERGY_URL: preset.energy?.origin ?? "",
            ANCIENTVOID_EVAL_ENERGY_TOKEN: energyToken?.trim() ?? "",
          },
        });
        this.child.once("error", (error) => console.error("Evaluation process could not start", error.message));
        this.child.once("close", (code) => {
          const state = code === 0 ? "finished" : code === 2 ? "partial" : "failed";
          void this.io.appendFile(journal, JSON.stringify({ ...launch, state }) + "\n", { flush: true })
            .catch((error: unknown) => console.error("Evaluation journal could not be updated", error))
            .finally(() => { this.active = null; this.child = null; });
        });
      } catch (error) {
        this.active = null;
        throw error;
      } finally {
        await log.close();
      }
      return launch;
    } finally {
      this.starting = false;
    }
  }

  close(): void {
    if (this.child?.connected) this.child.disconnect();
  }
}
