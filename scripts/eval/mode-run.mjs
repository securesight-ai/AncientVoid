/**
 * EPIC-P117 T117.17 (AC-P117-10): die Läufe der Messreihe „Arbeitsweise“ — Prüfstand-Hub, Zug, Swarm,
 * Abnahme. Zellen, Planung und Auswertung stehen in mode-metrics.mjs; Korpus, Arbeitskopie und Abnahme
 * kommen aus dem P84-Lauf (scripts/eval).
 *
 * Zeitlimit und offene Rückfrage sind Ergebnisse (ADR-0128). Ein Anbieterausfall während des Zugs ist
 * Infrastruktur (`invalid.jsonl`, Wiederholung). Die Load des Hub-Rechners wird alle zehn Sekunden
 * aufgezeichnet: Für eine Abnahme gilt ein Lauf nur unter Load (1 min) < 2 (Skill `messlauf`).
 */
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { copyFile, mkdir, readFile, rm, stat } from "node:fs/promises";
import { execFile } from "node:child_process";
import { loadavg } from "node:os";
import { dirname, join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";
import { startMesslaufHub } from "../messlauf-hub.mjs";
import { checkoutTask } from "./corpus.mjs";
import { connectHub } from "./hub.mjs";
import { ADAPTER, CELLS, IMPLEMENT, REVIEW, schedule, scopeOf, stats, tokensByTurn, tokensOf } from "./mode-metrics.mjs";
import { isInfrastructureFailure, OUTAGES } from "./protocol.mjs";
import { judgeWorkspace, prepareWorkspace } from "./workspace.mjs";

const exec = promisify(execFile);
export const repo = join(import.meta.dirname, "../..");
const TEST_RUN = /\b(vitest|npm (?:run )?test|playwright test)\b/;
const COMPACT = /compact|verdicht/i;
const IDLE = ["idle", "error", "stopped", "parked"];
const BLOCKED = ["error", "stopped", "parked", "interrupted", "waiting_approval"];
const ENDED = ["done", "failed", "cancelled"];
const FAILED = { baseline: 0, acceptance: false, lint: false, typecheck: false };
export const jsonLines = (path) => (readFileSync(path, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line)));
export const append = (path, value) => appendFileSync(path, JSON.stringify(value) + "\n", { flush: true, mode: 0o600 });

/** Ein Prüfstand-Hub (Mess-Hub) im selben Prozess; seine Arbeitskopien liegen unter `projectsDir`. */
export async function startStand(series, adapters) {
  const hub = await startMesslaufHub({
    label: `p117-${series}`, adapters,
    config: { hostMetrics: { enabled: false }, toolApprovals: "auto", defaultPermissionMode: "auto" },
  });
  return { hub, api: connectHub(hub.origin, hub.token), projectsDir: dirname(hub.project) };
}

/** Vor jeder Serie: Adapter und jedes Modell der Zellen stehen im Katalog des Prüfstand-Hubs. */
export async function preflight(api, cells) {
  if (!(await api("/api/adapters")).some(({ id }) => id === ADAPTER)) throw new Error(`missing adapter ${ADAPTER}`);
  const { models } = await api(`/api/adapters/${ADAPTER}/models`);
  for (const name of cells) {
    for (const model of [CELLS[name].first ?? CELLS[name].model, CELLS[name].second].filter(Boolean)) {
      if (!models.some((entry) => entry.id === model)) throw new Error(`${ADAPTER}: model ${model} missing from the configured catalogue`);
    }
  }
}

/** Was das Journal über die Züge einer Session sagt: Tokens, Verdichtungen, selbst gestartete Tests, Anbieterausfall. */
export function journal(events) {
  const cut = events.find((event) => event.payload?.kind === "provider.error" && OUTAGES.includes(event.payload.category));
  return {
    tokens: tokensOf(events),
    compactions: events.filter((event) => COMPACT.test(String(event.payload?.kind ?? "")) || COMPACT.test(String(event.summary ?? ""))).length,
    testRuns: events.filter((event) => event.type === "tool_use" && TEST_RUN.test(JSON.stringify(event.payload?.input ?? ""))).length,
    outage: cut ? `provider ${cut.payload.category} during turn` : null,
  };
}

/** Wartet auf das Ende des n-ten Zugs. Zeitlimit und offene Rückfrage sind Ergebnisse, nie Fehler. */
export async function waitTurn(api, sessionId, expected, timeoutMs) {
  const end = performance.now() + timeoutMs;
  for (;;) {
    const [record, { turns }] = await Promise.all([api(`/api/sessions/${sessionId}`), api(`/api/sessions/${sessionId}/turns`)]);
    if (turns.length >= expected && IDLE.includes(record.status)) {
      return turns.at(-1)?.outcome === "error" ? { status: record.status, aborted: "error" } : { status: record.status };
    }
    if (BLOCKED.includes(record.status)) return { status: record.status, aborted: record.status === "waiting_approval" ? "approval" : record.status };
    if (performance.now() > end) return { status: record.status, aborted: "timeout" };
    await delay(1000);
  }
}

/** Der ganze Ereignisstrom seitenweise; eine Antwort, die keine Liste ist, ist ein benannter Fehler statt eines spread-Absturzes. */
async function allEvents(hub, sessionId) {
  const out = [];
  for (let after = 0; ; ) {
    const { status, body } = await hub.api(`/api/sessions/${sessionId}/events?afterSeq=${after}&limit=2000`);
    if (!Array.isArray(body)) throw new Error(`events of ${sessionId}: HTTP ${status} ${JSON.stringify(body)?.slice(0, 200)}`);
    out.push(...body);
    if (body.length < 2000) return out;
    after = body.at(-1).seq;
  }
}

/** Geänderte Pfade einer Arbeitskopie gegen ihren Startcommit: unbeobachtet (`status --porcelain`) und committet (`diff` seit der Wurzel). */
async function gitStatus(directory) {
  const run = (args) => exec("git", args, { cwd: directory, maxBuffer: 8 * 1024 * 1024 }).then(({ stdout }) => stdout, () => "");
  const root = (await run(["rev-list", "--max-parents=0", "HEAD"])).trim().split("\n")[0];
  const [status, committed] = await Promise.all([run(["status", "--porcelain"]), root ? run(["diff", "--name-only", root, "HEAD"]) : ""]);
  return status + committed.split("\n").filter(Boolean).map((path) => `C  ${path}\n`).join("");
}

async function copyEditable(from, to, task) {
  for (const path of task.editable) {
    const source = join(from, path);
    if (!(await stat(source).catch(() => null))) continue;
    await mkdir(dirname(join(to, path)), { recursive: true });
    await copyFile(source, join(to, path));
  }
}

/** Löscht die Abhängigkeiten einer Arbeitskopie. Ein Testprozess des Agenten kann nach dem Zug noch kurz schreiben — dann kommt ENOTEMPTY, und ein neuer Versuch hilft. */
async function withRemovalRetry(remove) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await remove();
    } catch (error) {
      if (attempt >= 6 || !/ENOTEMPTY|EBUSY|EPERM/.test(String(error?.code ?? ""))) throw error;
      await delay(2_000 * attempt);
    }
  }
}
const release = (...directories) => withRemovalRetry(() => Promise.all(directories.map((directory) => rm(join(directory, "node_modules"), { recursive: true, force: true }))));
const removeWorkspace = (directory) => withRemovalRetry(() => rm(directory, { recursive: true, force: true }));
/** Infrastruktur laut P84-Lauf, dazu ein Arbeitskopie-Ordner, in dem noch ein Prozess des Agenten schreibt. */
const infra = (error) => isInfrastructureFailure(error) || /ENOTEMPTY|EBUSY|EPERM/.test(String(error?.code ?? ""));

async function turnsOf(api, sessionId) {
  const { turns } = await api(`/api/sessions/${sessionId}/turns`);
  return turns.map(({ turn, model, modelSource, durationMs, tokens, tokensSource, toolCalls, outcome }) => ({ turn, model, modelSource, durationMs, tokens, tokensSource, toolCalls, outcome }));
}

function addTokens(total, part) {
  for (const field of ["input", "cache", "output"]) total[field] = part[field] === null ? total[field] : (total[field] ?? 0) + part[field];
  total.estimated += part.estimated;
}

/** Einzelmodell und manuelle Modellfolge: eine Session, Zug 1 umsetzen, Zug 2 prüfen und korrigieren. */
async function runSessionJob({ hub, api, directory, task, cell, protocol }) {
  const build = join(directory, "build");
  await prepareWorkspace(repo, build, task, false);
  const timer = performance.now();
  const startedAt = new Date().toISOString();
  const record = await api("/api/sessions", { adapter: ADAPTER, model: cell.first, project: build, workspaceMode: "direct", prompt: IMPLEMENT(task) }, 201);
  if (record.model !== cell.first) throw new Error("Hub selected a different model");
  const sessionId = record.id;
  let outcome = "completed";
  let snapshot = false;
  try {
    const first = await waitTurn(api, sessionId, 1, protocol.timeoutMs);
    if (first.aborted) outcome = first.aborted;
    else if (cell.judgeFirst) {
      await copyEditable(build, join(directory, "first"), task);
      snapshot = true;
    }
    if (!first.aborted) {
      try {
        if (cell.second !== cell.first) await api(`/api/sessions/${sessionId}/steer`, { kind: "configure", model: cell.second }, 200);
        await api(`/api/sessions/${sessionId}/steer`, { kind: "prompt", text: REVIEW(task) }, 200);
        const second = await waitTurn(api, sessionId, 2, protocol.timeoutMs);
        if (second.aborted) outcome = second.aborted;
      } catch (error) {
        if (isInfrastructureFailure(error)) throw error;
        outcome = `fehler: ${error.message.slice(0, 200)}`;
      }
    }
  } finally {
    await api(`/api/sessions/${sessionId}/stop`, {}).catch(() => undefined);
  }
  const events = await allEvents(hub, sessionId);
  const notes = journal(events);
  if (notes.outage) throw new Error(`${sessionId}: ${notes.outage}`);
  const judged = outcome === "completed" ? await judgeWorkspace(repo, join(directory, "judge"), build, task) : { verdict: FAILED, why: { failures: [] } };
  const afterFirst = snapshot ? await judgeWorkspace(repo, join(directory, "judge-first"), join(directory, "first"), task) : null;
  await release(build, join(directory, "judge"), join(directory, "judge-first"));
  return {
    sessionIds: [sessionId], startedAt, wallMs: Math.round(performance.now() - timer),
    ...judged.verdict,
    ...(afterFirst ? { first: afterFirst.verdict } : {}),
    outcome, switched: cell.second !== cell.first,
    humanInterventions: outcome === "approval" ? 1 : 0,
    turns: await turnsOf(api, sessionId),
    perTurn: tokensByTurn(events),
    finalText: String(events.findLast((event) => event.type === "assistant" && typeof event.payload?.text === "string")?.payload.text ?? "").slice(0, 600),
    ...notes,
    scope: scopeOf(await gitStatus(build), task.editable),
    failures: judged.why.failures,
  };
}

/** Swarm: Plan-Session und Worker-Worktrees im Rahmen; abgenommen wird die Vereinigung der Worker-Änderungen. */
async function runSwarmJob({ hub, api, directory, task, cell, protocol }) {
  const build = join(directory, "build");
  await prepareWorkspace(repo, build, task, false);
  const timer = performance.now();
  const startedAt = new Date().toISOString();
  const swarm = await api("/api/swarms", {
    title: `P117 ${task.id}`, goal: IMPLEMENT(task), project: build,
    frame: { adapters: [ADAPTER], coordinatorAdapter: ADAPTER, models: [cell.model], maxTasks: protocol.swarm.maxTasks, maxDispatchesPerTask: 1, maxParallel: cell.maxParallel },
  }, 201);
  const path = `/api/swarms/${swarm.id}`;
  let run = swarm;
  let outcome = "completed";
  const end = performance.now() + protocol.swarm.timeoutMs;
  while (!ENDED.includes(run.status)) {
    if (run.status === "awaiting_gate") {
      await delay(protocol.swarm.gateGraceMs);
      run = await api(path);
      if (run.status === "awaiting_gate") {
        outcome = "gate";
        break;
      }
    } else if (performance.now() > end) {
      outcome = "timeout";
      break;
    }
    await delay(3000);
    run = await api(path);
  }
  if (!ENDED.includes(run.status)) run = await api(`${path}/cancel`, { reason: `Messreihe: ${outcome}` });
  if (outcome === "completed" && run.status !== "done") outcome = run.status;
  const wallMs = Math.round(performance.now() - timer);
  const gates = run.gates.filter((gate) => gate.answeredAt === null);
  const dispatches = run.tasks.flatMap((entry) => entry.dispatches).sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  const tokens = { input: null, cache: null, output: null, estimated: 0 };
  const scope = { changed: [], outside: [], ownTests: [] };
  const sessions = [];
  const union = join(directory, "union");
  await checkoutTask(repo, union, task.start);
  for (const sessionId of [run.coordinatorSessionId, ...dispatches.map((dispatch) => dispatch.sessionId)].filter(Boolean)) {
    const coordinator = sessionId === run.coordinatorSessionId;
    // Der Hub legt den Arbeitsort einer Worktree-Session deterministisch an (WorktreeManager.pathFor).
    const workdir = coordinator ? null : join(hub.dataDir, "worktrees", sessionId);
    const [record, events] = await Promise.all([api(`/api/sessions/${sessionId}`), allEvents(hub, sessionId)]);
    const notes = journal(events);
    if (notes.outage) throw new Error(`${sessionId}: ${notes.outage}`);
    addTokens(tokens, notes.tokens);
    sessions.push({ sessionId, role: coordinator ? "coordinator" : "worker", status: record.status, turns: await turnsOf(api, sessionId), ...notes });
    if (!workdir || !(await stat(workdir).catch(() => null))) continue;
    await copyEditable(workdir, union, task);
    const status = await gitStatus(workdir);
    sessions.at(-1).worktree = status.slice(0, 400);
    const part = scopeOf(status, task.editable);
    for (const field of Object.keys(scope)) scope[field] = [...new Set([...scope[field], ...part[field]])];
  }
  const workers = sessions.filter((session) => session.role === "worker").length;
  const judged = workers ? await judgeWorkspace(repo, join(directory, "judge"), union, task) : { verdict: FAILED, why: { failures: [] } };
  await release(build, join(directory, "judge"), union);
  return {
    sessionIds: sessions.map((session) => session.sessionId), startedAt, wallMs,
    ...judged.verdict, outcome,
    // Was der Swarm geplant und geliefert hat, in Kürze — die Nachschau braucht Titel und Schlussmeldungen.
    plan: run.tasks.map((entry) => ({ id: entry.id, title: entry.title, status: entry.status, result: entry.result?.text.slice(0, 240) ?? null })),
    planSource: run.planSource, tasks: run.tasks.length, workers, gates: gates.map((gate) => gate.reason),
    humanInterventions: gates.length, switched: false,
    turns: sessions,
    tokens,
    compactions: sessions.reduce((total, session) => total + session.compactions, 0),
    testRuns: sessions.reduce((total, session) => total + session.testRuns, 0),
    scope, failures: judged.why.failures,
  };
}

/** Die Serie: je Spur ein Lauf nach dem anderen; die lokale Zelle hat ihre eigene Spur (zwei Slots der Engine). */
export async function runSeries({ protocol, series, out, resume, cells, tasks, repetitions, parallel, localParallel = 1, repeats = [], repeatReason }) {
  const { hub, api, projectsDir } = await startStand(series, protocol.adapters);
  const destination = join(out, series);
  const file = join(destination, "runs.jsonl");
  let loadLog;
  try {
    await preflight(api, cells);
    mkdirSync(destination, { recursive: true, mode: 0o700 });
    if (!resume) writeFileSync(file, "", { flag: "wx", mode: 0o600 });
    // Die Agenten erben diesen Lauf: ihre Testläufe legen Temporäres hier ab, nicht im Wurzel-Temp.
    process.env.TMPDIR = join(destination, "agent-tmp");
    mkdirSync(process.env.TMPDIR, { recursive: true });
    const { jobs, nextAttempt } = schedule({ records: jsonLines(file), tasks, cells, repetitions, repeats });
    for (const key of repeats) append(join(destination, "invalid.jsonl"), { key, at: new Date().toISOString(), message: `repeated on request: ${repeatReason}` });
    loadLog = setInterval(() => append(join(destination, "load.jsonl"), { at: new Date().toISOString(), load1: Number(loadavg()[0].toFixed(2)) }), 10_000);
    console.log(`T117.17 ${series}: ${jobs.length} runs open`);
    let infraStreak = 0;
    const runJob = async (job) => {
      const name = `${job.task.id}-${job.repetition}-${job.cell.replace(/[^a-z0-9.-]/gi, "_")}-`;
      for (let tries = 1, attempt = nextAttempt(job.key); ; tries++, attempt++) {
        const directory = mkdtempSync(join(projectsDir, name));
        // Load (1 min) während des Laufs: Dauer ist nur mit ihrer Last vergleichbar.
        const loads = [];
        const sampler = setInterval(() => loads.push(Number(loadavg()[0].toFixed(2))), 10_000);
        let recorded = false;
        try {
          const args = { hub, api, directory, task: job.task, cell: CELLS[job.cell], protocol };
          const result = CELLS[job.cell].mode === "swarm" ? await runSwarmJob(args) : await runSessionJob(args);
          const record = { key: job.key, cell: job.cell, task: job.task.id, repetition: job.repetition, attempt, protocolHash: protocol.hash, load: stats(loads), ...result };
          append(file, record);
          recorded = true;
          infraStreak = 0;
          console.log(`${record.key} → ${record.outcome} acceptance=${record.acceptance} outside=${record.scope.outside.length} tokens=${record.tokens.input ?? "n/a"}+${record.tokens.output ?? "n/a"} ${Math.round(record.wallMs / 60_000)} min`);
          // Die Quelle einer Arbeitskopie ist nach der Abnahme nicht mehr nötig; die Belege stehen im Datensatz.
          // Ein noch schreibender Prozess des Agenten darf einen erfassten Lauf nicht entwerten: bleibt die Kopie, räumt sie der Hub-Stopp.
          await removeWorkspace(directory).catch((error) => console.warn(`T117.17 ${record.key}: Arbeitskopie bleibt (${error.code ?? error.message})`));
          return;
        } catch (error) {
          // Ein erfasster Lauf wird nie wiederholt, was auch nach dem Schreiben passiert.
          if (recorded) return;
          if (!infra(error)) {
            const where = String(error.stack ?? "").split("\n").slice(1, 4).map((line) => line.trim()).join(" | ");
            throw new Error(`T117.17 ${job.key} at ${directory}: ${error.message} (${where})`, { cause: error });
          }
          append(join(destination, "invalid.jsonl"), { key: job.key, attempt, at: new Date().toISOString(), message: error.message });
          if (++infraStreak >= 3) throw new Error(`T117.17 ${series}: three consecutive infrastructure failures, measurement stopped (${error.message})`, { cause: error });
          if (tries > protocol.maxInfraRetries) throw error;
          await delay(30_000 * attempt);
        } finally {
          clearInterval(sampler);
        }
      }
    };
    const lane = (jobs) => jobs.reduce((chain, job) => chain.then(() => runJob(job)), Promise.resolve());
    const local = jobs.filter((job) => CELLS[job.cell].spur === "lokal");
    const lanes = Array.from({ length: parallel }, () => []);
    jobs.filter((job) => CELLS[job.cell].spur !== "lokal").forEach((job, index) => lanes[index % lanes.length].push(job));
    const localLanes = Array.from({ length: localParallel }, () => []);
    local.forEach((job, index) => localLanes[index % localLanes.length].push(job));
    await Promise.all([...lanes.map(lane), ...localLanes.map(lane)]);
  } finally {
    clearInterval(loadLog);
    await hub.stop();
  }
}

/** Vor jeder Serie muss jedes Modell einen Zug mit Werkzeugnutzung bestehen (docs/evaluation-messlauf.md). */
export async function smoke({ series, adapters, cells }) {
  const { hub, api, projectsDir } = await startStand(series, adapters);
  try {
    await preflight(api, cells);
    const models = [...new Set(cells.flatMap((name) => [CELLS[name].first ?? CELLS[name].model, CELLS[name].second].filter(Boolean)))];
    for (const model of models) {
      const directory = mkdtempSync(join(projectsDir, "rauch-"));
      const record = await api("/api/sessions", { adapter: ADAPTER, model, project: directory, workspaceMode: "direct",
        prompt: "Lege in diesem Ordner die Datei rauchzeichen.txt mit dem Inhalt ok an. Mehr nicht." }, 201);
      const end = await waitTurn(api, record.id, 1, 5 * 60_000);
      await api(`/api/sessions/${record.id}/stop`, {}).catch(() => undefined);
      const events = await allEvents(hub, record.id);
      const notes = journal(events);
      // Werkzeugnutzung steht am Artefakt: Der native Adapter meldet die Werkzeug-Zeilen dieser OpenCode-Version nicht (BUG-0442).
      const artifact = (await readFile(join(directory, "rauchzeichen.txt"), "utf8").catch(() => null)) ?? "";
      const ok = !end.aborted && /^ok$/i.test(artifact.trim()) && notes.tokens.input !== null && notes.tokens.estimated === 0;
      console.log(`smoke ${model}: ${ok ? "ok" : "fehlgeschlagen"} zug=${end.aborted ?? "beendet"} artefakt=${JSON.stringify(artifact.trim().slice(0, 20))} tokens=${notes.tokens.input ?? "n/a"}+${notes.tokens.output ?? "n/a"} geschätzt=${notes.tokens.estimated}`);
      if (!ok) throw new Error(`smoke failed for ${model}`);
    }
  } finally {
    await hub.stop();
  }
}
