#!/usr/bin/env node
/**
 * Spiegel der Retarget-Checks (BUG-0411): ci-retarget.yml ruft ci.yml als reusable
 * Workflow auf, deshalb heißen die Checks dieses Laufs `retarget / verify` und
 * `retarget / e2e-pr`. Das Ruleset `main-gate` (Integration 15368) und der Wächter
 * (finish-gate.mjs) kennen nur `verify` und `e2e-pr`. Dieses Skript liest die Jobs
 * des eigenen Laufs und legt am PR-Kopf Check-Runs mit den erwarteten Namen und dem
 * Ergebnis der Quell-Jobs an. Fehlt ein Quell-Job oder ist sein Ergebnis keins der
 * übernehmbaren, meldet der Spiegel Rot — das Tor bleibt zu.
 */
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const PREFIX = "retarget / ";
export const TARGETS = ["verify", "e2e-pr"];
const TAKEOVER = new Set(["success", "failure", "cancelled", "skipped", "timed_out"]);

/** Jobs-Liste eines Laufs → Check-Run-Payloads am PR-Kopf. Kein I/O. */
export function spiegel(jobs) {
  return TARGETS.map((target) => {
    const source = PREFIX + target;
    const job = jobs.find((j) => j.name === source);
    const faithful = job?.status === "completed" && TAKEOVER.has(job.conclusion);
    const conclusion = faithful ? job.conclusion : "failure";
    const stand = !job ? "fehlt im Lauf" : job.status !== "completed" ? `nicht beendet (${job.status})` : `Ergebnis ${job.conclusion} wird nicht übernommen`;
    return {
      name: target,
      status: "completed",
      conclusion,
      output: {
        title: `${source}: ${faithful ? job.conclusion : stand} → ${conclusion}`,
        summary: faithful
          ? `Spiegel von \`${source}\` (BUG-0411).`
          : `Spiegel von \`${source}\` (BUG-0411): ${stand}. Das Ruleset bleibt zu, bis der Retarget-Lauf den Job liefert.`,
      },
      faithful,
    };
  });
}

/** Liest die Jobs, legt die Spiegel an; wahr, wenn jeder Spiegel seinem Quell-Job entspricht. */
export function mirror({ repo, runId, sha }, api) {
  const jobs = api("GET", `repos/${repo}/actions/runs/${runId}/jobs?filter=latest&per_page=100`).jobs;
  const payloads = spiegel(jobs);
  for (const { faithful, ...payload } of payloads) {
    api("POST", `repos/${repo}/check-runs`, { ...payload, head_sha: sha, details_url: `https://github.com/${repo}/actions/runs/${runId}` });
    console.log(`${payload.name}: ${payload.conclusion}${faithful ? "" : " (keine Übernahme)"}`);
  }
  return payloads.every((p) => p.faithful);
}

const api = (method, path, body) =>
  JSON.parse(execFileSync("gh", ["api", "--method", method, path, ...(body ? ["--input", "-"] : [])], { encoding: "utf8", input: body ? JSON.stringify(body) : "", stdio: ["pipe", "pipe", "inherit"] }));

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { GITHUB_REPOSITORY: repo, GITHUB_RUN_ID: runId, PR_HEAD_SHA: sha } = process.env;
  if (!repo || !runId || !sha) throw new Error("GITHUB_REPOSITORY, GITHUB_RUN_ID und PR_HEAD_SHA müssen gesetzt sein");
  process.exitCode = mirror({ repo, runId, sha }, api) ? 0 : 1;
}
