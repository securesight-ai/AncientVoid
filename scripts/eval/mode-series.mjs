#!/usr/bin/env node
/**
 * EPIC-P117 T117.17 (AC-P117-10): Messreihe „Arbeitsweise“ — Einzelmodell, manuelle Modellfolge, Swarm.
 *
 * Drei Arbeitsweisen erledigen dieselben eingefrorenen Aufgaben aus dem P84-Korpus, jede Zelle im
 * selben Harness. Zellen und Auswertung: mode-metrics.mjs. Läufe: mode-run.mjs. Bericht: mode-report.mjs.
 *
 * Aufruf:
 *   node scripts/eval/mode-series.mjs plan   --out <ordner> [--tasks a,b] [--cells a,b] [--timeout-minutes 30]
 *   node scripts/eval/mode-series.mjs smoke  --out <ordner> [--cells a,b]
 *   node scripts/eval/mode-series.mjs run    --out <ordner> --series <name> [--resume] [--pairs <n>] [--cells a,b] [--tasks a,b] [--parallel <n>]
 *   node scripts/eval/mode-series.mjs report --out <ordner> --series <name>
 */
import { execFile } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { readCorpus } from "./corpus.mjs";
import { ADAPTER, CELLS, DEFAULT_TASKS, IMPLEMENT, REVIEW, selectCells } from "./mode-metrics.mjs";
import { loadSummary, markdown } from "./mode-report.mjs";
import { jsonLines, preflight, runSeries, smoke, startStand } from "./mode-run.mjs";
import { sha256 } from "./protocol.mjs";

const exec = promisify(execFile);
const repo = join(import.meta.dirname, "../..");
const adapters = () => [{ id: ADAPTER, module: "@ancientvoid/adapter-opencode", config: { extraArgs: ["--auto"] } }];

function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith("--")) {
      args._.push(argv[i]);
      continue;
    }
    const key = argv[i].slice(2);
    if (key === "resume") args[key] = true;
    else args[key] = argv[++i];
  }
  return args;
}

async function plan(args) {
  const corpus = readCorpus();
  const taskIds = args.tasks ? args.tasks.split(",") : DEFAULT_TASKS;
  for (const id of taskIds) if (!corpus.tasks.some((task) => task.id === id)) throw new Error(`Corpus has no task ${id}`);
  const cells = selectCells(args.cells ? args.cells.split(",") : undefined);
  const stand = await startStand("plan", adapters());
  try {
    await preflight(stand.api, cells);
  } finally {
    await stand.hub.stop();
  }
  const timeoutMs = Number(args["timeout-minutes"] ?? 30) * 60_000;
  const protocol = {
    version: 1,
    purpose: "EPIC-P117 T117.17: Arbeitsweise Einzelmodell, manuelle Modellfolge, Swarm (AC-P117-10)",
    plannedAt: new Date().toISOString(),
    corpus: { file: "scripts/eval/corpus.json", sha256: corpus.hash, tasks: taskIds },
    repetitions: 3,
    timeoutMs,
    maxInfraRetries: 2,
    swarm: { maxTasks: 3, timeoutMs: 3 * timeoutMs, gateGraceMs: 60_000 },
    cells,
    cellDefinitions: Object.fromEntries(cells.map((cell) => [cell, CELLS[cell]])),
    harness: { name: "opencode", version: (await exec("opencode", ["--version"])).stdout.trim() },
    hubCommit: (await exec("git", ["rev-parse", "HEAD"], { cwd: repo })).stdout.trim(),
    adapters: adapters(),
    prompts: {
      implement: IMPLEMENT({ prompt: "<Aufgabe>", editable: ["<Datei>"] }),
      review: REVIEW({ editable: ["<Datei>"] }),
    },
  };
  protocol.hash = sha256(JSON.stringify(protocol));
  mkdirSync(args.out, { recursive: true, mode: 0o700 });
  writeFileSync(join(args.out, "protocol.json"), JSON.stringify(protocol, null, 2) + "\n", { mode: 0o600, flag: "wx" });
  console.log(JSON.stringify(protocol, null, 2));
}

async function run(args) {
  const protocol = JSON.parse(readFileSync(join(args.out, "protocol.json"), "utf8"));
  const corpus = readCorpus();
  if (corpus.hash !== protocol.corpus.sha256) throw new Error("The corpus changed since planning");
  const cells = args.cells ? args.cells.split(",") : protocol.cells;
  if (cells.some((cell) => !protocol.cells.includes(cell))) throw new Error("--cells must be a subset of the planned cells");
  const taskIds = args.tasks ? args.tasks.split(",") : protocol.corpus.tasks;
  const repeats = args.repeat ? args.repeat.split(",") : [];
  if (repeats.length && !args["repeat-reason"]) throw new Error("--repeat needs --repeat-reason <grund>");
  await runSeries({
    protocol, series: args.series, out: args.out, resume: Boolean(args.resume), cells,
    tasks: taskIds.map((id) => corpus.tasks.find((task) => task.id === id)),
    repetitions: args.pairs ? Number(args.pairs) : protocol.repetitions,
    parallel: args.parallel ? Number(args.parallel) : 2,
    localParallel: args["local-parallel"] ? Number(args["local-parallel"]) : 1,
    repeats, repeatReason: args["repeat-reason"],
  });
}

async function report(args) {
  const protocol = JSON.parse(readFileSync(join(args.out, "protocol.json"), "utf8"));
  const directory = join(args.out, args.series);
  const loadFile = join(directory, "load.jsonl");
  const text = markdown({
    protocol, series: args.series, records: jsonLines(join(directory, "runs.jsonl")),
    load: loadSummary(existsSync(loadFile) ? jsonLines(loadFile) : []),
  });
  writeFileSync(join(directory, "report.md"), text, { mode: 0o600 });
  console.log(text);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  try {
    if (args._[0] === "plan" && args.out) return await plan(args);
    if (args._[0] === "smoke" && args.out) return await smoke({ series: "smoke", adapters: adapters(), cells: selectCells(args.cells ? args.cells.split(",") : undefined) });
    if (args._[0] === "run" && args.out && args.series) return await run(args);
    if (args._[0] === "report" && args.out && args.series) return await report(args);
    process.stderr.write("usage: mode-series.mjs plan|smoke|run|report --out <dir> [--tasks a,b] [--cells a,b] [--timeout-minutes 30] [--series <name>] [--resume] [--pairs <n>] [--parallel <n>]\n");
    return 2;
  } catch (error) {
    process.stderr.write(`mode-series: ${error.message}\n${String(error.cause?.stack ?? "").split("\n").slice(0, 6).join("\n")}\n`);
    return 2;
  }
}

if (process.argv[1] && process.argv[1].endsWith("mode-series.mjs")) process.exit(await main());
