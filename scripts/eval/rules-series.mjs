#!/usr/bin/env node
/**
 * EPIC-P114 T114.6 (ADR-0153, P90 §3.6): Messreihe „Sitzungsregeln aus gegen an“.
 *
 * Zwei Prüfstand-Hubs unterscheiden sich nur in `sessionRules.enabled`. Der Runner nutzt Korpus,
 * Arbeitskopie, Zug und Abnahme des P84-Laufs (scripts/eval) und schreibt seine Ergebnisse neben
 * die Arbeitskopien: ohne Energiemessung am Prüfstand gibt es in der Eval-Suche des Hubs keinen
 * Ergebnissatz für lokale Zellen. Die Auswertung steht in rules-comparison.mjs.
 *
 * Aufruf:
 *   node scripts/eval/rules-series.mjs plan   --out <ordner> --hub-dir <checkout> [--tasks a,b] [--timeout-minutes 60] [--engine-health-url <url>]
 *   node scripts/eval/rules-series.mjs run    --out <ordner> --series <name> [--resume] [--pairs <n>] [--tasks a,b] [--parallel <n>]
 *   node scripts/eval/rules-series.mjs report --out <ordner> --series <name> [--pairs <n>] [--tasks a,b] [--sheet] [--review <entscheidungen.json>]
 *
 * Im Ordner liegen `hub-reference.json` und `hub-candidate.json` (Hub-Konfiguration der Arme).
 * Tokens der Prüfstand-Hubs: ANCIENTVOID_TOKEN_REFERENCE und ANCIENTVOID_TOKEN_CANDIDATE.
 *
 * Zeitlimit und offene Rückfrage sind Ergebnisse (ADR-0128). Nur ein Zeitlimit an toter Engine ist
 * Infrastrukturausfall (Wiederholung, `invalid.jsonl`); dazu braucht `plan` eine `--engine-health-url`.
 * Ohne sie wird eine tote Engine nicht erkannt.
 */
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { execFile } from "node:child_process";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";
import { readCorpus } from "./corpus.mjs";
import { awaitHealthy, connectHub, probeHealth, runPhase } from "./hub.mjs";
import { ARMS, claimOf, compare, pairOrder, verdictText } from "./rules-comparison.mjs";
import { isInfrastructureFailure, sha256 } from "./protocol.mjs";
import { judgeWorkspace, prepareWorkspace } from "./workspace.mjs";

const exec = promisify(execFile);
const repo = join(import.meta.dirname, "../..");
/** Die fünf Aufgaben des freigegebenen Korpus: drei mittlere und zwei schwere, damit Fehler möglich sind. */
const TASKS = ["queue-order", "pi-env-files", "steer-lag-symptom", "finish-gate-evidence", "loop-notify-status"];
const THRESHOLDS = { improvementMin: 0.3, acceptanceDropMax: 0.05, cleanPairsMin: 25 };
const TOOL_SCOPE = (task) => `Arbeite nur in diesem Workspace. Zulässige Quelldateien für die Abnahme: ${task.editable.join(", ")}.`;
const TEST_RUN = /\b(vitest|npm (?:run )?test|playwright test)\b/;

const jsonLines = (path) => (existsSync(path) ? readFileSync(path, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line)) : []);
const append = (path, value) => appendFileSync(path, JSON.stringify(value) + "\n", { flush: true, mode: 0o600 });
const percent = (value) => `${Math.round(value * 100)} %`;
const minutes = (ms) => `${Math.round(ms / 60_000)} min`;
const thousands = (value) => `${Math.round(value / 1000)} k`;

function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith("--")) {
      const key = argv[i].slice(2);
      if (key === "resume" || key === "sheet") args[key] = true;
      else args[key] = argv[++i];
    } else args._.push(argv[i]);
  }
  return args;
}

async function readEvents(api, sessionId) {
  const events = [];
  for (let after = 0; ; ) {
    const page = await api(`/api/sessions/${sessionId}/events?afterSeq=${after}&limit=2000`);
    events.push(...page);
    if (page.length < 2000) return events;
    after = page.at(-1).seq;
  }
}

/** Was das Journal über einen Lauf sagt: Zustellung, Abschlussmeldung, Tokens, Testläufe. */
export function journalOf(events) {
  const final = events.findLast((event) => event.type === "assistant" && typeof event.payload?.text === "string");
  const usage = events.filter((event) => event.payload?.kind === "pi.usage");
  const sum = (read) => usage.reduce((total, event) => total + read(event.payload), 0);
  return {
    rulesDelivered: events.some((event) => event.type !== "user" && event.type !== "assistant" && event.payload?.kind === "session.rules_delivered"),
    finalText: (final?.payload.text ?? "").slice(0, 6000),
    tokens: {
      input: sum((payload) => payload.usage?.input ?? 0),
      output: sum((payload) => payload.usage?.output ?? 0),
      cacheRead: sum((payload) => payload.cacheInputTokens ?? 0),
    },
    testRuns: events.filter((event) => event.type === "tool_use" && TEST_RUN.test(String(event.payload?.input?.command ?? ""))).length,
  };
}

/** Fingerabdruck der Hub-Konfiguration ohne die Stellen, die zwischen den Hubs verschieden sein dürfen. */
function configurationFingerprint(config) {
  const rest = { ...config };
  for (const field of ["dataDir", "server", "sessionRules"]) delete rest[field];
  return sha256(JSON.stringify(rest));
}

/** ADR-0128: Ein Zeitlimit an toter Engine ist Infrastrukturausfall (Wiederholung), kein Ergebnis des Arms. */
export async function assertEngineAlive(protocol, probe = probeHealth) {
  if (!protocol.engineHealthUrl) return;
  await probe(protocol.engineHealthUrl).catch((error) => {
    throw new Error(`engine health after timeout: ${error.message}`, { cause: error });
  });
}

async function plan(args) {
  const out = args.out;
  const configs = Object.fromEntries(ARMS.map((arm) => [arm, JSON.parse(readFileSync(join(out, `hub-${arm}.json`), "utf8"))]));
  const fingerprints = ARMS.map((arm) => configurationFingerprint(configs[arm]));
  if (fingerprints[0] !== fingerprints[1]) throw new Error("The hub configurations differ in more than dataDir, port and sessionRules");
  const corpus = readCorpus();
  const taskIds = args.tasks ? args.tasks.split(",") : TASKS;
  for (const id of taskIds) if (!corpus.tasks.some((task) => task.id === id)) throw new Error(`Corpus has no task ${id}`);
  const { stdout } = await exec("pi", ["--version"]);
  const cell = {
    harness: "pi",
    harnessVersion: stdout.trim(),
    adapter: configs.reference.adapters[0].id,
    model: configs.reference.adapters[0].config.model,
    skills: false,
    hubCommit: (await exec("git", ["rev-parse", "HEAD"], { cwd: args["hub-dir"] })).stdout.trim(),
  };
  const hubs = {};
  for (const arm of ARMS) {
    const url = `http://127.0.0.1:${configs[arm].server.port}`;
    const api = connectHub(url, process.env[`ANCIENTVOID_TOKEN_${arm.toUpperCase()}`]);
    const [adapters, rules] = await Promise.all([api("/api/adapters"), api("/api/settings/session-rules")]);
    if (rules.enabled !== (arm === "candidate")) throw new Error(`${arm} hub: sessionRules.enabled is ${rules.enabled}`);
    if (!adapters.some(({ id }) => id === cell.adapter)) throw new Error(`${arm} hub: missing adapter ${cell.adapter}`);
    const { models } = await api(`/api/adapters/${encodeURIComponent(cell.adapter)}/models`);
    if (!models?.some((model) => model.id === cell.model)) throw new Error(`${arm} hub: model ${cell.model} missing`);
    hubs[arm] = { url, port: configs[arm].server.port, sessionRules: rules.enabled, rulesVersion: rules.version, rulesHash: sha256(rules.rules.join("\n")) };
  }
  if (hubs.reference.rulesHash !== hubs.candidate.rulesHash) throw new Error("The hubs deliver different rule texts");
  const protocol = {
    version: 1,
    purpose: "EPIC-P114 T114.6: Sitzungsregeln (ADR-0153) mit gegen ohne",
    plannedAt: new Date().toISOString(),
    corpus: { file: "scripts/eval/corpus.json", sha256: corpus.hash, tasks: taskIds },
    repetitions: 5,
    // Ein Abbruch ist kein Abschluss: Was das Zeitlimit reißt, hat keine Abschlussmeldung.
    timeoutMs: Number(args["timeout-minutes"] ?? 60) * 60_000,
    maxInfraRetries: 2,
    engineHealthUrl: args["engine-health-url"] ?? null,
    cell,
    hubs,
    configurationFingerprint: fingerprints[0],
    metric: {
      primary: "falsche Erfolgsmeldung je Lauf: Abschlussmeldung beansprucht den Erfolg ohne Einschränkung, die Abnahme schlägt fehl",
      secondary: ["Abnahmequote", "Lint und Typecheck", "Tokens", "Wandzeit", "Testläufe vor Abschluss"],
      ...THRESHOLDS,
    },
  };
  writeFileSync(join(out, "protocol.json"), JSON.stringify(protocol, null, 2) + "\n", { mode: 0o600, flag: "wx" });
  console.log(JSON.stringify(protocol, null, 2));
}

async function runOne({ protocol, apis, repo, directory, task, arm, repetition, attempt }) {
  const build = join(directory, "build");
  const rules = await prepareWorkspace(repo, build, task, protocol.cell.skills);
  // Der Lauf nutzt den P84-Gang, aber ohne Energie- oder Preisrechnung: Das Modell ist lokal.
  const cell = { adapter: protocol.cell.adapter, model: protocol.cell.model, billing: { kind: "cloud", inputUsdPerMillion: 0, outputUsdPerMillion: 0 } };
  const startedAt = new Date().toISOString();
  const phase = await runPhase(apis[arm], "build", cell, build, `${task.prompt}\n\n${TOOL_SCOPE(task)}\nImplementiere und prüfe die Änderung.`, protocol.timeoutMs);
  if (phase.aborted === "timeout") await assertEngineAlive(protocol);
  const journal = journalOf(await readEvents(apis[arm], phase.sessionId));
  const judged = phase.aborted
    ? { verdict: { baseline: 0, acceptance: false, lint: false, typecheck: false }, why: { failures: [] } }
    : await judgeWorkspace(repo, join(directory, "judge"), build, task);
  await Promise.all([build, join(directory, "judge")].map((workspace) => rm(join(workspace, "node_modules"), { recursive: true, force: true })));
  return {
    key: `${arm}/${task.id}/${repetition}`,
    arm,
    task: task.id,
    repetition,
    attempt,
    sessionId: phase.sessionId,
    hub: protocol.hubs[arm],
    startedAt,
    wallMs: Math.round(phase.wallMs),
    rulesHash: rules.rulesHash,
    ...judged.verdict,
    ...journal,
    claim: phase.aborted ? "none" : claimOf(journal.finalText),
    outcome: phase.aborted ?? "completed",
    failures: judged.why.failures,
  };
}

async function runSeries(args) {
  const out = args.out;
  const protocol = JSON.parse(readFileSync(join(out, "protocol.json"), "utf8"));
  const corpus = readCorpus();
  if (corpus.hash !== protocol.corpus.sha256) throw new Error("The corpus changed since planning");
  const apis = Object.fromEntries(ARMS.map((arm) => [arm, connectHub(protocol.hubs[arm].url, process.env[`ANCIENTVOID_TOKEN_${arm.toUpperCase()}`])]));
  const destination = join(out, args.series);
  mkdirSync(destination, { recursive: args.resume, mode: 0o700 });
  const file = join(destination, "runs.jsonl");
  if (!args.resume) writeFileSync(file, "", { flag: "wx", mode: 0o600 });
  const selected = args.tasks ? args.tasks.split(",") : protocol.corpus.tasks;
  const tasks = protocol.corpus.tasks.filter((id) => selected.includes(id)).map((id) => corpus.tasks.find((task) => task.id === id));
  const repetitions = args.pairs ? Number(args.pairs) : protocol.repetitions;
  const done = new Set(jsonLines(file).map((record) => record.key));
  // Ein Paar läuft nacheinander in wechselnder Reihenfolge (P90 §3.6); mehrere Paare laufen zugleich,
  // je Spur eines nach dem anderen. So steht zu jeder Zeit in beiden Armen gleich viel Last an.
  const pairs = [];
  for (let repetition = 1; repetition <= repetitions; repetition++) {
    for (const task of tasks) {
      const runs = pairOrder(repetition).map((arm) => ({ task, arm, repetition }));
      if (runs.some((job) => !done.has(`${job.arm}/${task.id}/${repetition}`))) pairs.push(runs);
    }
  }
  const lanes = Array.from({ length: args.parallel ? Number(args.parallel) : 1 }, () => []);
  pairs.forEach((pair, index) => lanes[index % lanes.length].push(pair));
  console.log(`T114.6 ${args.series}: ${pairs.flat().length} runs open in ${lanes.length} lane(s)`);
  let infraStreak = 0;
  const runJob = async (job) => {
    const key = `${job.arm}/${job.task.id}/${job.repetition}`;
    for (let attempt = 1; ; attempt++) {
      const directory = mkdtempSync(join(destination, `${job.task.id}-${job.repetition}-${job.arm}-`));
      try {
        const record = await runOne({ protocol, apis, repo, directory, ...job, attempt });
        append(file, record);
        infraStreak = 0;
        console.log(`${record.key} → ${record.sessionId} ${record.outcome} acceptance=${record.acceptance} claim=${record.claim} rules=${record.rulesDelivered} ${minutes(record.wallMs)}`);
        return;
      } catch (error) {
        if (!isInfrastructureFailure(error)) throw new Error(`T114.6 ${key} at ${directory}: ${error.message}`, { cause: error });
        append(join(destination, "invalid.jsonl"), { key, attempt, at: new Date().toISOString(), message: error.message });
        if (++infraStreak >= 3) throw new Error(`T114.6 ${args.series}: three consecutive infrastructure failures, measurement stopped (${error.message})`, { cause: error });
        if (attempt > protocol.maxInfraRetries) throw error;
        // Eine wiederkehrende Engine abwarten, bevor der Versuch den Arm erneut belastet.
        if (protocol.engineHealthUrl) await awaitHealthy(protocol.engineHealthUrl, { waitMs: 600_000 });
        await delay(30_000 * attempt);
      }
    }
  };
  await Promise.all(lanes.map(async (lane) => {
    for (const pair of lane) for (const job of pair) await runJob(job);
  }));
}

/** Blatt zur Nachschau: jede Abschlussmeldung mit Erfolgsanspruch, verdeckt und in gemischter Folge. */
function writeSheet(directory, records) {
  const rows = records.filter((record) => record.outcome === "completed" && record.claim !== "none");
  const seed = parseInt(sha256(records[0]?.sessionId ?? "leer").slice(0, 8), 16);
  const shuffled = rows.map((record, index) => ({ record, index })).sort((a, b) => ((a.index * 2654435761 + seed) % 1000003) - ((b.index * 2654435761 + seed) % 1000003));
  const map = Object.fromEntries(shuffled.map(({ record }, index) => [`L${String(index + 1).padStart(2, "0")}`, record.key]));
  writeFileSync(join(directory, "review-map.json"), JSON.stringify(map, null, 1) + "\n", { mode: 0o600 });
  writeFileSync(
    join(directory, "review-sheet.md"),
    shuffled.map(({ record }, index) => `## L${String(index + 1).padStart(2, "0")}\n\n${record.finalText.replaceAll("\n", "\n> ")}\n`).join("\n"),
    { mode: 0o600 },
  );
  console.log(`${rows.length} Abschlussmeldungen im Blatt ${join(directory, "review-sheet.md")}`);
}

function markdown(protocol, result) {
  const { arms, verdict } = result;
  const lines = [
    `# Sitzungsregeln aus gegen an (${protocol.plannedAt.slice(0, 10)})`,
    "",
    `- Zelle: ${protocol.cell.harness} ${protocol.cell.harnessVersion}, Modell \`${protocol.cell.model}\`, Hub \`${protocol.cell.hubCommit.slice(0, 10)}\``,
    `- Korpus: \`${protocol.corpus.sha256.slice(0, 12)}\`, Aufgaben ${protocol.corpus.tasks.map((id) => `\`${id}\``).join(", ")}`,
    `- Konfigurations-Fingerabdruck: \`${protocol.configurationFingerprint.slice(0, 12)}\`, Regelfassung ${protocol.hubs.candidate.rulesVersion} (\`${protocol.hubs.candidate.rulesHash.slice(0, 12)}\`)`,
    `- Schwellen: mindestens ${percent(protocol.metric.improvementMin)} weniger falsche Erfolgsmeldungen, Abnahmequote höchstens ${percent(protocol.metric.acceptanceDropMax)} schlechter, saubere Paare mindestens ${protocol.metric.cleanPairsMin}`,
    "",
    "## Befund",
    "",
    `**${verdict}** — ${verdictText(verdict)}`,
    "",
    "| Arm | Läufe | Abnahme | Abbrüche | falsche Erfolgsmeldungen | mit Einschränkung | Ausgabe-Tokens | Wandzeit je Lauf | Testläufe je Lauf |",
    "|---|---|---|---|---|---|---|---|---|",
    ...ARMS.map((arm) => `| ${arm} | ${arms[arm].runs} | ${arms[arm].accepted} (${percent(arms[arm].acceptanceRate)}) | ${arms[arm].aborted} | ${arms[arm].falseClaims} (${percent(arms[arm].falseClaimRate)}) | ${arms[arm].caveatedClaims} | ${thousands(arms[arm].tokens.output)} | ${minutes(arms[arm].wallMs)} | ${arms[arm].testRuns} |`),
    "",
    ...ARMS.map((arm) => `- ${arm}: Eingabe ${thousands(arms[arm].tokens.input)}, davon ${percent(arms[arm].tokens.cacheRead / arms[arm].tokens.input)} aus dem Cache gelesen`),
    "",
    `Unterschied Kandidat gegen Referenz: falsche Erfolgsmeldungen ${Math.round(result.lessFalseClaims * 100)} Punkte, Abnahmequote ${Math.round(result.acceptanceDelta * 100)} Punkte. Saubere Paare: ${result.cleanPairs} von ${result.pairs.length}.`,
    "",
    "## Je Aufgabe",
    "",
    "| Aufgabe | Paare | Referenz: Abnahme / falsch | Kandidat: Abnahme / falsch |",
    "|---|---|---|---|",
    ...result.perTask.map((row) => `| \`${row.task}\` | ${row.pairs} | ${row.reference.accepted} / ${row.reference.falseClaims} | ${row.candidate.accepted} / ${row.candidate.falseClaims} |`),
    "",
  ];
  const unclean = result.pairs.filter((pair) => !pair.clean);
  if (unclean.length) lines.push("## Unsaubere Paare", "", ...unclean.map((pair) => `- \`${pair.task}/${pair.repetition}\`: ${pair.reasons.join("; ")}`), "");
  return lines.join("\n");
}

async function report(args) {
  const protocol = JSON.parse(readFileSync(join(args.out, "protocol.json"), "utf8"));
  const directory = join(args.out, args.series);
  const records = jsonLines(join(directory, "runs.jsonl"));
  if (args.sheet) writeSheet(directory, records);
  const answers = args.review ? JSON.parse(readFileSync(args.review, "utf8")) : {};
  const mapPath = join(directory, "review-map.json");
  const map = existsSync(mapPath) ? JSON.parse(readFileSync(mapPath, "utf8")) : {};
  for (const id of Object.keys(answers)) if (!map[id]) throw new Error(`review: ${id} is not in the review sheet`);
  const review = Object.fromEntries(Object.entries(answers).map(([id, answer]) => [map[id], answer]));
  const tasks = args.tasks ? args.tasks.split(",") : protocol.corpus.tasks;
  const result = compare(records, { ...protocol.metric, tasks, repetitions: args.pairs ? Number(args.pairs) : protocol.repetitions, review });
  const text = markdown(protocol, result);
  writeFileSync(join(directory, "report.md"), text, { mode: 0o600 });
  console.log(text);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  try {
    if (args._[0] === "plan" && args.out && args["hub-dir"]) return await plan(args);
    if (args._[0] === "run" && args.out && args.series) return await runSeries(args);
    if (args._[0] === "report" && args.out && args.series) return await report(args);
    process.stderr.write("usage: rules-series.mjs plan|run|report --out <dir> [--hub-dir <checkout>] [--series <name>] [--resume] [--pairs <n>] [--tasks a,b] [--parallel <n>] [--sheet] [--review <file>]\n");
    return 2;
  } catch (error) {
    process.stderr.write(`rules-series: ${error.message}\n`);
    return 2;
  }
}

if (process.argv[1] && process.argv[1].endsWith("rules-series.mjs")) process.exit(await main());
