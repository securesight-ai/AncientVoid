import { appendFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { parseJUnit } from "./ci-e2e-report.mjs";

export function githubApi(token, repository, request = globalThis.fetch) {
  if (!token || !/^[\w.-]+\/[\w.-]+$/.test(repository ?? "")) throw new Error("GitHub token/repository missing or invalid");
  return async (method, path, body) => {
    const response = await request(`https://api.github.com/repos/${repository}/${path}`, {
      method,
      headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "Content-Type": "application/json" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    if (!response.ok) {
      const error = new Error(`GitHub ${method} ${path}: HTTP ${response.status}`);
      error.status = response.status;
      throw error;
    }
    return response.status === 204 ? null : response.json();
  };
}

// Only fast-forward: an accidentally diverged pipeline branch must fail visibly.
export async function syncPipeline(api) {
  const main = await api("GET", "git/ref/heads/main");
  const sha = main.object.sha;
  try {
    await api("GET", "git/ref/heads/ci/full-suite");
  } catch (error) {
    if (error.status !== 404) throw error;
    await api("POST", "git/refs", { ref: "refs/heads/ci/full-suite", sha });
    return sha;
  }
  await api("PATCH", "git/refs/heads/ci/full-suite", { sha, force: false });
  return sha;
}

export async function pipelineSha(api) {
  return (await api("GET", "git/ref/heads/ci/full-suite")).object.sha;
}

const realSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Resolve für den Nightly-Start: liefert den Testbranch-SHA erst, wenn er dem
 * main-HEAD entspricht. Ein manueller Start direkt nach einem Merge kann sonst
 * den Vorgänger-Stand testen, während pipeline-sync noch läuft (gesehen
 * 16.11.2026, BUG-0185-Nachlauf). Nach Ablauf der Frist laut scheitern statt
 * still einen veralteten Stand zu prüfen — ein hängender Sync ist ein eigener
 * Befund (nightly-bugs erfasst ihn dann). main wird je Durchlauf neu gelesen:
 * zieht es während des Wartens nach, ist der neue HEAD der Maßstab (BUG-0393).
 */
export async function resolvePipeline(api, { waitMs = 90_000, stepMs = 5_000, sleep = realSleep, catchUp = false } = {}) {
  const deadline = Date.now() + waitMs;
  let caughtUp = false;
  for (;;) {
    const head = (await api("GET", "git/ref/heads/main")).object.sha;
    const sha = await pipelineSha(api);
    if (sha === head) return sha;
    // BUG-0419: Auto-Merges (GITHUB_TOKEN) lösen kein push-Ereignis aus, der Cron von pipeline-sync
    // läuft gedrosselt. Statt auf ihn zu warten, zieht der Nightly den Testbranch selbst nach
    // (derselbe Fast-Forward wie pipeline-sync; ein divergierter Branch scheitert weiter laut).
    if (catchUp && !caughtUp) {
      caughtUp = true;
      await syncPipeline(api);
      continue;
    }
    if (Date.now() >= deadline) throw new Error(`ci/full-suite (${sha.slice(0, 8)}) liegt hinter main (${head.slice(0, 8)}) — Pipeline-Sync nicht erfolgt`);
    await sleep(stepMs);
  }
}

const SYNC_WORKFLOW = "pipeline-sync";
// Lauf-Schlüssel des Nightly: ein Ticket je Workflow, offen solange der Workflow rot ist (EPIC-P94).
const RUN_KEY = "nightly";
const RED = ["failure", "timed_out", "action_required", "startup_failure"];
const failed = (conclusion) => RED.includes(conclusion);
const END_MARKER = "<!-- /ancientvoid-nightly -->";
const markerOf = (key) => `<!-- ancientvoid-nightly:${key} -->`;
const openBugs = (result) => result.filter((issue) => !issue.pull_request);
const REPRODUCTION = "Reproduktion: Kommandos des Jobs auf diesem Commit ausführen; Fehler zuerst als Produkt/Test oder Infrastruktur klassifizieren (docs/ci-runbook.md). Ein roter Lauf ist kein bestandener Test.";

// The aggregate e2e job gets no ticket beside a red shard (it would only duplicate the shards').
const SHARD = /^e2e-shards \(\d+\)$/;
const AGGREGATE = "e2e";

async function listAll(api, path, pick) {
  const items = [];
  for (let page = 1; ; page++) {
    const result = pick(await api("GET", `${path}&per_page=100&page=${page}`));
    items.push(...result);
    if (result.length < 100) break;
  }
  return items;
}

// Berichtsartefakte des Nightly (nightly.yml lädt sie unter diesen Namen hoch) und die JUnit-Datei
// darin. Fehlt die Datei, steht das im Ticket — kein stilles Zurückfallen auf die Job-Ebene.
const REPORTS = [
  { job: SHARD, artifact: (job) => job.replace("e2e-shards (", "e2e-report-shard-").replace(")", ""), file: ["test-results", "e2e-junit.xml"], projects: true },
  { job: /^vitest-full$/, artifact: () => "vitest-junit", file: ["vitest-junit.xml"], projects: false },
];

function readReport(job, reportDir) {
  const report = REPORTS.find((candidate) => candidate.job.test(job));
  if (!report) return undefined;
  const artifact = report.artifact(job);
  if (!reportDir) return { artifact, missing: "fehlt" };
  try {
    const xml = readFileSync(join(reportDir, artifact, ...report.file), "utf-8");
    // Die Auswertung ist regexbasiert und läse kaputtes XML still als „kein Test“: jede
    // geöffnete <testsuite>/<testcase> muss geschlossen sein.
    for (const tag of ["testsuite", "testcase"]) {
      const open = [...xml.matchAll(new RegExp(`<${tag}\\b[^>]*(?<!/)>`, "g"))].length;
      const close = [...xml.matchAll(new RegExp(`</${tag}>`, "g"))].length;
      if (open !== close) throw new Error(`kein gültiges JUnit: ${open}× <${tag}> gegenüber ${close}× </${tag}>`);
    }
    const { tests, cases } = parseJUnit(xml);
    // Playwright trägt das Projekt (mobile/desktop) als testsuite-hostname, vitest den Runner.
    return tests > 0 ? { artifact, cases: report.projects ? cases : cases.map((entry) => ({ ...entry, project: "" })) } : { artifact, missing: "fehlt oder enthält keinen Test" };
  } catch (error) {
    // ENOENT/ENOTDIR heißt nicht vorhanden; alles andere ist eine Lese- oder Parse-Störung.
    return { artifact, missing: `${["ENOENT", "ENOTDIR"].includes(error.code) ? "fehlt" : "nicht lesbar"} (${cut(error.message.split("\n")[0])})` };
  }
}

// Erstzeile eines Fehlertexts, begrenzt — der Pfad des Runners ist lang, die Ursache steht vorn.
const cut = (text, max = 200) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

// Je Spec-Datei die Zähler (rote Dateien = fehlgeschlagen oder flaky) und darunter die Testnamen.
function specTable(cases) {
  const files = new Map();
  for (const entry of cases) {
    const counts = files.get(entry.file) ?? { failed: 0, flaky: 0, skipped: 0 };
    if (entry.status === "failed" || entry.status === "error") counts.failed++;
    else if (entry.status === "flaky") counts.flaky++;
    else if (entry.status === "skipped") counts.skipped++;
    files.set(entry.file, counts);
  }
  const red = [...files].filter(([, counts]) => counts.failed + counts.flaky > 0).sort(([a], [b]) => a.localeCompare(b));
  const broken = cases.filter((entry) => entry.status !== "passed" && entry.status !== "skipped").sort((a, b) => a.file.localeCompare(b.file) || a.name.localeCompare(b.name));
  return { red, broken };
}

// „N. roter Lauf in Folge“: Läufe des Workflows, jüngster zuerst; abgebrochene beweisen nichts und
// werden übersprungen. Steht der Lauf nicht in der Seite, bleibt die Zahl unbekannt statt falsch.
async function redStreak(api, run) {
  let history;
  try {
    history = (await api("GET", `actions/workflows/${run.workflow_id}/runs?status=completed&per_page=50`)).workflow_runs;
  } catch (error) {
    return `Zähler unbekannt (Laufliste nicht lesbar: ${error.message})`;
  }
  const index = history.findIndex((entry) => entry.id === run.id);
  if (index < 0) return "Zähler unbekannt (Lauf nicht unter den jüngsten 50 Läufen)";
  let count = 0;
  for (const entry of history.slice(index)) {
    if (entry.conclusion === "cancelled") continue;
    if (!failed(entry.conclusion)) break;
    count++;
  }
  return count === 1 ? "**1. roter Lauf in Folge**" : `**${count}. rote Läufe in Folge**`;
}

function runDuration(run) {
  if (typeof run.run_duration_ms === "number") return `${Math.round(run.run_duration_ms / 60_000)} min (run_duration_ms)`;
  const ms = Date.parse(run.updated_at) - Date.parse(run.created_at);
  return Number.isNaN(ms) ? "unbekannt" : `${Math.round(ms / 60_000)} min (updated_at − created_at)`;
}

// Das Repository ist öffentlich: Eine Meldung aus einem Testlauf kann Tokens enthalten, die ein Test
// protokolliert hat. Ersetzt tokenförmige Fragmente und entschärft HTML-Kommentare (sonst ließe sich
// der verwaltete Block über die Meldung fälschen).
const SECRETS = [
  [/\b(?:gh[pousr]_[A-Za-z0-9]{8,}|github_pat_[A-Za-z0-9_]{8,}|avt_[A-Za-z0-9]{8,}|xox[baprs]-[A-Za-z0-9-]{8,}|sk-[A-Za-z0-9_-]{16,})/g, "[redacted]"],
  [/\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi, "Bearer [redacted]"],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g, "[redacted]"],
  [/<!--/g, "&lt;!--"],
];
export function redact(text) {
  return SECRETS.reduce((out, [pattern, replacement]) => out.replace(pattern, replacement), text);
}

// Ersetzt den verwalteten Block zwischen Marker und Endmarker; Text außerhalb bleibt.
function replaceBlock(body, block) {
  const marker = block.slice(0, block.indexOf("\n"));
  const start = body.lastIndexOf(marker);
  const end = body.indexOf(END_MARKER, start);
  return end < 0 ? `${body}\n\n${block}` : body.slice(0, start) + block + body.slice(end + END_MARKER.length);
}

async function upsertRunTicket(api, run, failures, reportDir) {
  const occurrence = `<!-- run:${run.id}:${run.run_attempt} -->`;
  const reported = failures.map((job) => {
    const report = readReport(job.name, reportDir);
    const red = report?.cases ? specTable(report.cases).red : [];
    return { job, report, red };
  });
  // Rote Spec-Dateien = Dateien mit fehlgeschlagenen Tests, über E2E und Vitest.
  const specs = [...new Set(reported.flatMap(({ red }) => red.filter(([, counts]) => counts.failed > 0).map(([file]) => file)))].sort();
  const table = ["| Job | Ergebnis | Tests | Spec-Dateien |", "|---|---|---|---|"];
  const sections = [];
  for (const { job, report, red } of reported) {
    const counts = report && !report.missing ? `${red.reduce((sum, [, counts]) => sum + counts.failed, 0)} | ${red.filter(([, c]) => c.failed > 0).length}` : "— | —";
    table.push(`| [${job.name}](${job.html_url}) | ${job.conclusion} | ${counts} |`);
    if (!report) continue;
    sections.push("", `### [${job.name}](${job.html_url}) — Bericht \`${report.artifact}\``, "");
    if (report.missing) {
      sections.push(`Berichtsartefakt \`${report.artifact}\` ${report.missing} — keine Testliste für diesen Lauf.`);
    } else if (red.length === 0) {
      sections.push("Bericht ohne fehlgeschlagenen Test — der Job ist außerhalb der Tests rot (Timeout, Hook, Abbruch).");
    } else {
      sections.push("| Spec-Datei | fehlgeschlagen | flaky | übersprungen |", "|---|---|---|---|");
      for (const [file, count] of red) sections.push(`| \`${file}\` | ${count.failed} | ${count.flaky} | ${count.skipped} |`);
      const broken = specTable(report.cases).broken;
      sections.push("", ...broken.flatMap((entry) => [
        `- \`${entry.file}${entry.line ? `:${entry.line}` : ""}\` › ${entry.name}${entry.project ? ` (${entry.project})` : ""}${entry.status === "flaky" ? " · flaky" : ""}`,
        ...(entry.message ? [`  ${redact(entry.message)}`] : []),
      ]));
    }
  }
  const block = [
    markerOf(RUN_KEY),
    occurrence,
    `<!-- specs:${JSON.stringify(specs)} -->`,
    "Automatisch erkannter Pipeline-Fehler (EPIC-P94, Lauf-Ticket — offen, solange der Nightly rot ist).",
    "",
    `[Lauf und Artefakte](${run.html_url}) — ID ${run.id}, Versuch ${run.run_attempt}`,
    `Commit: ${run.head_sha} · Branch: ${run.head_branch}`,
    `Laufzeit: ${runDuration(run)}`,
    await redStreak(api, run),
    "",
    ...table,
    ...sections,
    "",
    REPRODUCTION,
    END_MARKER,
  ].join("\n");
  const issues = await listAll(api, "issues?state=open&labels=bug", openBugs);
  const existing = issues.find((issue) => issue.body?.includes(markerOf(RUN_KEY)));
  if (!existing) return (await api("POST", "issues", { title: `CI-Bug: ${RUN_KEY}`, labels: ["bug", "type: ci-bug"], body: `${block}\n` })).number;
  if (existing.body.includes(occurrence)) {
    // Eine erneute Zustellung kann Berichte ergänzen, etwa nach einem Downloadfehler.
    // Bereits belegte Befunde bleiben erhalten, wenn ein Artefakt inzwischen fehlt.
    const reports = reported.flatMap(({ report }) => report ? [report] : []);
    const wasMissing = ({ artifact }) => existing.body.includes(`Berichtsartefakt \`${artifact}\` fehlt`) || existing.body.includes(`Berichtsartefakt \`${artifact}\` nicht lesbar`);
    if (!reports.some((report) => !report.missing && wasMissing(report))
      || reports.some((report) => report.missing && !wasMissing(report))) return existing.number;
  }
  await api("PATCH", `issues/${existing.number}`, { body: replaceBlock(existing.body, block) });
  // Ein Kommentar entsteht nur, wenn sich die Liste der roten Spec-Dateien ändert; sonst wächst nur der Zähler im Body.
  const previous = existing.body.match(/<!-- specs:(\[[^\]]*\]) -->/)?.[1];
  if (previous === undefined) return existing.number;
  const before = JSON.parse(previous);
  const added = specs.filter((file) => !before.includes(file));
  const removed = before.filter((file) => !specs.includes(file));
  if (added.length + removed.length > 0) {
    await api("POST", `issues/${existing.number}/comments`, {
      body: `Rote Spec-Dateien geändert (Lauf ${run.html_url}): ${[...added.map((file) => `+${file}`), ...removed.map((file) => `−${file}`)].join(", ")}`,
    });
  }
  return existing.number;
}

export async function reportFailures(api, run, { reportDir } = {}) {
  if (![RUN_KEY, SYNC_WORKFLOW].includes(run.name) || run.event === "pull_request" || !failed(run.conclusion)) return [];
  const jobs = await listAll(api, `actions/runs/${run.id}/jobs?filter=latest`, (result) => result.jobs);
  const shardRed = jobs.some((job) => SHARD.test(job.name) && failed(job.conclusion));
  const failures = jobs.filter((job) => failed(job.conclusion) && !(shardRed && job.name === AGGREGATE));
  // A workflow can fail before a runner/job starts; that must still create a bug.
  if (failures.length === 0) failures.push({ name: "workflow startup", conclusion: run.conclusion, html_url: run.html_url });
  if (run.name === RUN_KEY) return [await upsertRunTicket(api, run, failures, reportDir)];
  const issues = await listAll(api, "issues?state=open&labels=bug", openBugs);
  const numbers = [];
  for (const job of failures) {
    const marker = markerOf(`${run.name}/${job.name}`);
    const occurrence = `<!-- run:${run.id}:${run.run_attempt} -->`;
    const body = `${marker}\n${occurrence}\nAutomatisch erkannter Pipeline-Fehler (EPIC-P28, K1–K10).\n\nJob: ${job.name}\nCommit: ${run.head_sha}\nBranch: ${run.head_branch}\nErgebnis: ${job.conclusion}\n\n[Lauf und Artefakte](${run.html_url}) · [Job](${job.html_url})\n\n${REPRODUCTION}\n${END_MARKER}\n`;
    const existing = issues.find((issue) => issue.body?.includes(marker));
    if (existing) {
      // Updating the body is idempotent, even when workflow_run is redelivered.
      if (!existing.body.includes(occurrence)) await api("PATCH", `issues/${existing.number}`, { body: replaceBlock(existing.body, body) });
      numbers.push(existing.number);
    } else {
      const issue = await api("POST", "issues", { title: `CI-Bug: ${run.name} / ${job.name}`, labels: ["bug", "type: ci-bug"], body });
      numbers.push(issue.number);
    }
  }
  return numbers;
}

/**
 * EPIC-P71: Ein abgeschlossener nightly-Lauf schließt offene CI-Bug-Issues
 * der Jobs, die in diesem Lauf grün waren — mit Evidenz-Kommentar (Run-ID,
 * SHA, Job-Link), dem Muster des manuellen Schließens von #54–#57. Rot
 * gebliebene Jobs bleiben offen und werden von reportFailures aktualisiert;
 * nach dem Schließen erzeugt ein neuer Fehler wie bisher eine neue Issue.
 * Tickets von Jobs, die der Lauf nicht mehr kennt (umbenannt oder entfernt),
 * schließt er genauso; ein Lauf, der älter ist als das Ticket, beweist das nicht.
 * Abgebrochene Läufe schließen nichts. Redelivery ist idempotent: geschlossene
 * Issues tauchen im Open-Listing nicht mehr auf, die Concurrency-Gruppe
 * serialisiert report/close desselben Ereignisses.
 */
export async function closeResolved(api, run) {
  if (run.name !== "nightly" || run.event === "pull_request" || run.conclusion === "cancelled") return [];
  const jobs = await listAll(api, `actions/runs/${run.id}/jobs?filter=latest`, (result) => result.jobs);
  const byName = new Map(jobs.map((job) => [job.name, job]));
  // Das Lauf-Ticket schließt nur ein komplett grüner Lauf; Startup-Fehlern hat kein Job entsprochen.
  const resolved = (key) => (key === RUN_KEY || key === "workflow startup" ? run.conclusion === "success" : byName.get(key)?.conclusion === "success");
  // Ein Job, den dieser Lauf nicht mehr kennt (umbenannt oder entfernt), wird nie mehr grün —
  // sein Ticket bliebe sonst ewig offen. Läufe, die älter sind als das Ticket (Re-Run eines
  // alten Laufs), konnten seinen Job noch nicht kennen und beweisen nichts.
  const orphan = (key, issue) => key !== RUN_KEY && key !== "workflow startup" && !key.startsWith(`${SYNC_WORKFLOW}/`) && !byName.has(key) && Date.parse(run.created_at) >= Date.parse(issue.created_at);
  if (!jobs.some((job) => job.conclusion === "success")) return [];
  const issues = await listAll(api, "issues?state=open&labels=bug", openBugs);
  const numbers = [];
  for (const issue of issues) {
    const key = issue.body?.match(/<!-- ancientvoid-nightly:(.+?) -->/)?.[1];
    if (!key) continue;
    const gone = orphan(key, issue);
    if (!resolved(key) && !gone) continue;
    const job = byName.get(key);
    const outcome = gone ? "existiert in diesem Lauf nicht mehr (umbenannt oder entfernt)" : key === RUN_KEY ? "ist in diesem Lauf komplett grün" : "ist in diesem Lauf grün";
    const evidence = `Automatisch geschlossen (EPIC-P71): ${key === RUN_KEY ? "Der Nightly" : `Job »${key}«`} ${outcome}.\nRun: ${run.html_url} (ID ${run.id}, Versuch ${run.run_attempt})\nCommit: ${run.head_sha}${job ? `\nJob: ${job.html_url}` : ""}\n\nTritt der Fehler erneut auf, erzeugt der nächste rote Lauf automatisch ein neues Ticket; Re-Open: \`gh issue reopen ${issue.number}\` (docs/issues.md).`;
    await api("POST", `issues/${issue.number}/comments`, { body: evidence });
    await api("PATCH", `issues/${issue.number}`, { state: "closed", state_reason: "completed" });
    numbers.push(issue.number);
  }
  return numbers;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const api = githubApi(process.env.GH_TOKEN, process.env.GITHUB_REPOSITORY);
  if (["sync", "resolve"].includes(process.argv[2])) {
    const sha = process.argv[2] === "sync" ? await syncPipeline(api) : await resolvePipeline(api, { catchUp: true });
    appendFileSync(process.env.GITHUB_OUTPUT, `sha=${sha}\n`);
  } else if (process.argv[2] === "report") {
    const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, "utf8"));
    const id = event.inputs?.run_id;
    if (!event.workflow_run && !/^\d+$/.test(id ?? "")) throw new Error("Missing/invalid CI run ID");
    const run = event.workflow_run ?? await api("GET", `actions/runs/${id}`);
    console.log("CI bug issues:", await reportFailures(api, run, { reportDir: process.env.CI_REPORT_DIR }));
  } else if (process.argv[2] === "close") {
    const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, "utf8"));
    if (!event.workflow_run) throw new Error("close requires a workflow_run event (not workflow_dispatch)");
    console.log("Closed CI bug issues:", await closeResolved(api, event.workflow_run));
  } else {
    throw new Error("Usage: node scripts/ci-pipeline.mjs sync|resolve|report|close");
  }
}
