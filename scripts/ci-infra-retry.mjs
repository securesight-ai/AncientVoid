// Einmaliger Neustart bei reinem Infrastruktur-Ausfall (docs/ci-runbook.md §3: „Runner-Abbruch,
// Netzfehler bei checkout/npm ci → einmal neu starten“). Test-, Lint-, Typ- und Check-Fehler
// werden nie wiederholt: sobald das Log eine Testverletzung zeigt, bleibt der Lauf rot.
import { pathToFileURL } from "node:url";

const INFRA = [
  /unable to access 'https:\/\/github\.com\/[^']*': The requested URL returned error: 5\d\d/,
  /The runner has received a shutdown signal/,
  /lost communication with the server/i,
  /\b(ECONNRESET|ETIMEDOUT|EAI_AGAIN)\b.*(npm|registry|download)/i,
  /npm error network /,
  /HttpError: .*(502|503|504)/,
];
const PRODUCT = [/^\S*\s+FAIL\s/m, /Test Files\s+.*\bfailed\b/, /##\[error\](check:|test:fast|lint|typecheck|pwa-build)/];

/** Reiner Infrastrukturfehler: mindestens ein Netz-/Runner-Muster und kein Produktmuster. */
export function isInfraFailure(log) {
  const text = log.replace(new RegExp(String.fromCharCode(27) + "\\[[0-9;]*m", "g"), "");
  return INFRA.some((re) => re.test(text)) && !PRODUCT.some((re) => re.test(text));
}

/** Entscheidet je Lauf; `deps` kapselt GitHub, damit der Test ohne Netz läuft. */
export async function retryIfInfra(run, deps) {
  if (run.conclusion !== "failure") return { action: "skip", reason: `Ergebnis ${run.conclusion}` };
  if (run.run_attempt !== 1) return { action: "skip", reason: "schon wiederholt (höchstens ein Neustart)" };
  if (run.event !== "pull_request") return { action: "skip", reason: "nur PR-Läufe" };
  const failed = (await deps.jobs(run.id)).filter((j) => j.conclusion === "failure");
  if (failed.length === 0) return { action: "skip", reason: "kein roter Job" };
  for (const job of failed) {
    if (!isInfraFailure(await deps.log(job.id))) return { action: "skip", reason: `${job.name}: kein reiner Infrastrukturfehler` };
  }
  await deps.rerunFailed(run.id);
  return { action: "rerun", jobs: failed.map((j) => j.name) };
}

async function main() {
  const { GH_TOKEN: token, GH_REPO: repo, RUN_ID: runId } = process.env;
  if (!token || !/^[\w.-]+\/[\w.-]+$/.test(repo ?? "") || !/^\d+$/.test(runId ?? "")) throw new Error("GH_TOKEN, GH_REPO und RUN_ID nötig");
  const call = async (method, path, accept = "application/vnd.github+json") => {
    const r = await globalThis.fetch(`https://api.github.com/repos/${repo}/${path}`, { method, headers: { Authorization: `Bearer ${token}`, Accept: accept } });
    if (!r.ok) throw new Error(`GitHub ${method} ${path}: HTTP ${r.status}`);
    return r;
  };
  const run = await (await call("GET", `actions/runs/${runId}`)).json();
  const result = await retryIfInfra(run, {
    jobs: async (id) => (await (await call("GET", `actions/runs/${id}/jobs?per_page=100`)).json()).jobs,
    log: async (id) => (await call("GET", `actions/jobs/${id}/logs`)).text(),
    rerunFailed: (id) => call("POST", `actions/runs/${id}/rerun-failed-jobs`),
  });
  console.log(JSON.stringify(result));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main().catch((e) => { console.error(e.message); process.exit(1); });
