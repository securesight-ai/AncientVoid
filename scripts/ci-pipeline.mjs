import { appendFileSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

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
 * Befund (nightly-bugs erfasst ihn dann).
 */
export async function resolvePipeline(api, { waitMs = 90_000, stepMs = 5_000, sleep = realSleep } = {}) {
  const head = (await api("GET", "git/ref/heads/main")).object.sha;
  const deadline = Date.now() + waitMs;
  for (;;) {
    const sha = await pipelineSha(api);
    if (sha === head) return sha;
    if (Date.now() >= deadline) throw new Error(`ci/full-suite (${sha.slice(0, 8)}) liegt hinter main (${head.slice(0, 8)}) — Pipeline-Sync nicht erfolgt`);
    await sleep(stepMs);
  }
}

const SYNC_WORKFLOW = "pipeline-sync";

// Der Aggregations-Job `e2e` fällt, sobald ein Shard rot ist (ci-e2e-aggregate.mjs), und
// beschreibt dann keinen eigenen Befund — sein Ticket wäre die Dublette der Shard-Tickets
// (gesehen: #452 neben #450/#451/#460/#466, 26.–30.11.2026).
const SHARD = /^e2e-shards \(\d+\)$/;
const AGGREGATE = "e2e";

export async function reportFailures(api, run) {
  const failed = (conclusion) => ["failure", "timed_out", "action_required", "startup_failure"].includes(conclusion);
  if (!["nightly", SYNC_WORKFLOW].includes(run.name) || run.event === "pull_request" || !failed(run.conclusion)) return [];
  const jobs = [];
  for (let page = 1; ; page++) {
    const result = await api("GET", `actions/runs/${run.id}/jobs?filter=latest&per_page=100&page=${page}`);
    jobs.push(...result.jobs);
    if (result.jobs.length < 100) break;
  }
  const shardRed = jobs.some((job) => SHARD.test(job.name) && failed(job.conclusion));
  const failures = jobs.filter((job) => failed(job.conclusion) && !(shardRed && job.name === AGGREGATE));
  // A workflow can fail before a runner/job starts; that must still create a bug.
  if (failures.length === 0) failures.push({ name: "workflow startup", conclusion: run.conclusion, html_url: run.html_url });
  const issues = [];
  for (let page = 1; ; page++) {
    const result = await api("GET", `issues?state=open&labels=bug&per_page=100&page=${page}`);
    issues.push(...result.filter((issue) => !issue.pull_request));
    if (result.length < 100) break;
  }
  const numbers = [];
  for (const job of failures) {
    const key = run.name === "nightly" ? job.name : `${run.name}/${job.name}`;
    const marker = `<!-- ancientvoid-nightly:${key} -->`;
    const endMarker = "<!-- /ancientvoid-nightly -->";
    const occurrence = `<!-- run:${run.id}:${run.run_attempt} -->`;
    const body = `${marker}\n${occurrence}\nAutomatisch erkannter Pipeline-Fehler (EPIC-P28, K1–K10).\n\nJob: ${job.name}\nCommit: ${run.head_sha}\nBranch: ${run.head_branch}\nErgebnis: ${job.conclusion}\n\n[Lauf und Artefakte](${run.html_url}) · [Job](${job.html_url})\n\nReproduktion: Kommandos des Jobs auf diesem Commit ausführen; Fehler zuerst als Produkt/Test oder Infrastruktur klassifizieren (docs/ci-runbook.md). Ein roter Lauf ist kein bestandener Test.\n${endMarker}\n`;
    const existing = issues.find((issue) => issue.body?.includes(marker));
    if (existing) {
      // Updating the body is idempotent, even when workflow_run is redelivered.
      if (!existing.body.includes(occurrence)) {
        const start = existing.body.lastIndexOf(marker);
        const end = existing.body.indexOf(endMarker, start);
        const updated = end < 0 ? `${existing.body}\n\n${body}` : existing.body.slice(0, start) + body + existing.body.slice(end + endMarker.length);
        await api("PATCH", `issues/${existing.number}`, { body: updated });
      }
      numbers.push(existing.number);
    } else {
      const issue = await api("POST", "issues", { title: `CI-Bug: ${run.name} / ${job.name}`, labels: ["bug"], body });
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
  const jobs = [];
  for (let page = 1; ; page++) {
    const result = await api("GET", `actions/runs/${run.id}/jobs?filter=latest&per_page=100&page=${page}`);
    jobs.push(...result.jobs);
    if (result.jobs.length < 100) break;
  }
  const byName = new Map(jobs.map((job) => [job.name, job]));
  // Startup-Fehlern hat kein Job entsprochen; ein insgesamt grüner Lauf belegt, dass der Start wieder geht.
  const resolved = (key) => (key === "workflow startup" && run.conclusion === "success") || byName.get(key)?.conclusion === "success";
  // Ein Job, den dieser Lauf nicht mehr kennt (umbenannt oder entfernt), wird nie mehr grün —
  // sein Ticket bliebe sonst ewig offen. Läufe, die älter sind als das Ticket (Re-Run eines
  // alten Laufs), konnten seinen Job noch nicht kennen und beweisen nichts.
  const orphan = (key, issue) => key !== "workflow startup" && !key.startsWith(`${SYNC_WORKFLOW}/`) && !byName.has(key) && Date.parse(run.created_at) >= Date.parse(issue.created_at);
  if (!jobs.some((job) => job.conclusion === "success")) return [];
  const issues = [];
  for (let page = 1; ; page++) {
    const result = await api("GET", `issues?state=open&labels=bug&per_page=100&page=${page}`);
    issues.push(...result.filter((issue) => !issue.pull_request));
    if (result.length < 100) break;
  }
  const numbers = [];
  for (const issue of issues) {
    const key = issue.body?.match(/<!-- ancientvoid-nightly:(.+?) -->/)?.[1];
    if (!key) continue;
    const gone = orphan(key, issue);
    if (!resolved(key) && !gone) continue;
    const job = byName.get(key);
    const evidence = `Automatisch geschlossen (EPIC-P71): Job »${key}« ${gone ? "existiert in diesem Lauf nicht mehr (umbenannt oder entfernt)" : "ist in diesem Lauf grün"}.\nRun: ${run.html_url} (ID ${run.id}, Versuch ${run.run_attempt})\nCommit: ${run.head_sha}${job ? `\nJob: ${job.html_url}` : ""}\n\nTritt der Fehler erneut auf, erzeugt der nächste rote Lauf automatisch eine neue Issue; Re-Open: \`gh issue reopen ${issue.number}\` (docs/issues.md).`;
    await api("POST", `issues/${issue.number}/comments`, { body: evidence });
    await api("PATCH", `issues/${issue.number}`, { state: "closed", state_reason: "completed" });
    numbers.push(issue.number);
  }
  return numbers;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const api = githubApi(process.env.GH_TOKEN, process.env.GITHUB_REPOSITORY);
  if (["sync", "resolve"].includes(process.argv[2])) {
    const sha = process.argv[2] === "sync" ? await syncPipeline(api) : await resolvePipeline(api);
    appendFileSync(process.env.GITHUB_OUTPUT, `sha=${sha}\n`);
  } else if (process.argv[2] === "report") {
    const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, "utf8"));
    const id = event.inputs?.run_id;
    if (!event.workflow_run && !/^\d+$/.test(id ?? "")) throw new Error("Missing/invalid CI run ID");
    const run = event.workflow_run ?? await api("GET", `actions/runs/${id}`);
    console.log("CI bug issues:", await reportFailures(api, run));
  } else if (process.argv[2] === "close") {
    const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, "utf8"));
    if (!event.workflow_run) throw new Error("close requires a workflow_run event (not workflow_dispatch)");
    console.log("Closed CI bug issues:", await closeResolved(api, event.workflow_run));
  } else {
    throw new Error("Usage: node scripts/ci-pipeline.mjs sync|resolve|report|close");
  }
}
