#!/usr/bin/env node
// Label-Taxonomie für GitHub UND GitLab aus einer Quelle (docs/issues.md §Labels).
//
//   node scripts/forge-labels.mjs defs  [--apply]          Label-Definitionen anlegen/angleichen
//   node scripts/forge-labels.mjs bugs  [--apply]          Issue-Labels nachziehen (BUG → severity/area aus bugs/*.md, EPIC → type: epic)
//   node scripts/forge-labels.mjs issue --number N         Labels aus dem Formular-Body (env ISSUE_BODY; Workflow issue-labels.yml)
//   node scripts/forge-labels.mjs prs   [--apply]          alle bestehenden PRs nachlabeln (risk/intent aus dem Titel)
//   node scripts/forge-labels.mjs pr --number N --title T   PR-Labels risk/intent aus dem Titel (Workflow pr-labels.yml)
//
// Ohne --apply nur Trockenlauf. Es werden nur Labels HINZUGEFÜGT, nie entfernt (Handpflege bleibt).
// Git/Markdown ist SSOT: severity/area kommen aus dem Frontmatter der Bug-Akte.
//
// Schreibweise: GitHub kennt keine Scoped Labels → `severity: S2`; GitLab → `severity::S2`
// (exklusiv je Präfix). Die Definition ist dieselbe, nur der Trenner unterscheidet sich.
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseFrontmatter } from "./issue-audit.mjs";
import { AREAS, INTENTS, RISK_NAMES, SEVERITIES, SEVERITY_COLORS, TYPES, labelName, labelsForBug, labelsForIssueForm, labelsForIssueTitle, labelsForPrTitle } from "./forge-label-rules.mjs";

export { labelName, labelsForBug, labelsForIssueForm, labelsForIssueTitle, labelsForPrTitle };

// Altlabels bleiben unverändert (Templates, Bridge, Automerge hängen daran).
const LEGACY = [["bug", "d73a4a", "Something isn't working"], ["enhancement", "a2eeef", "New feature or request"], ["session", "5319e7", "Issue-Session-Bridge (ADR-0094)"], ["automerge", "0e8a16", "Merge nur über finish-gate"]];

const RISK_COLORS = { safe: "0e8a16", verified: "1d76db", risky: "d93f0b" };

/** Alle Soll-Labels als { name, color, description } je Forge (PR-Labels `risk`/`intent` nur GitHub: GitLab-MRs sind seit 16.11. nicht mehr in Gebrauch). */
export function definitions(forge) {
  const out = LEGACY.map(([name, color, description]) => ({ name, color, description }));
  for (const [value, description] of Object.entries(SEVERITIES)) out.push({ name: labelName(forge, "severity", value), color: SEVERITY_COLORS[value], description });
  for (const area of AREAS) out.push({ name: labelName(forge, "area", area), color: "0e8a16", description: `Bereich ${area}` });
  for (const [value, description] of Object.entries(TYPES)) out.push({ name: labelName(forge, "type", value), color: "1d76db", description });
  if (forge === "github") {
    for (const name of Object.values(RISK_NAMES)) out.push({ name: labelName(forge, "risk", name), color: RISK_COLORS[name], description: "Risiko-Stufe des PR-Titels (Commit-Notation)" });
    for (const name of Object.values(INTENTS)) out.push({ name: labelName(forge, "intent", name), color: "c5def5", description: "Absicht des PR-Titels (Commit-Notation)" });
  }
  return out;
}

/** Plan: fehlende bzw. abweichende Definitionen. */
export function planDefs(existing, wanted) {
  const have = new Map(existing.map((l) => [l.name.toLowerCase(), l]));
  const create = [], update = [];
  for (const w of wanted) {
    const h = have.get(w.name.toLowerCase());
    if (!h) create.push(w);
    else if (h.color.replace("#", "").toLowerCase() !== w.color.toLowerCase() && !LEGACY.some(([n]) => n === w.name)) update.push(w);
  }
  return { create, update };
}

// ---- Forge-Clients (Basis-URL und Token per Umgebung; über den Vermittler: av-zugang url github-api / gitlab-api) ----
export function githubClient({ api = process.env.FORGE_GITHUB_API ?? "https://api.github.com", repo = process.env.FORGE_GITHUB_REPO ?? "securesight-ai/AncientVoid", token = process.env.GH_TOKEN ?? "", fetchImpl = globalThis.fetch } = {}) {
  const call = async (method, path, body) => {
    let res;
    for (let versuch = 0; ; versuch++) { // 5xx sind bei GitHub meist kurz: drei Wiederholungen mit Pause
      res = await fetchImpl(`${api}/repos/${repo}${path}`, { method, headers: { accept: "application/vnd.github+json", ...(token ? { authorization: `Bearer ${token}` } : {}), "content-type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) });
      if (res.status < 500 || versuch >= 3) break;
      await new Promise((r) => setTimeout(r, 2000 * (versuch + 1)));
    }
    if (!res.ok) throw new Error(`GitHub ${method} ${path}: ${res.status}`);
    return res.status === 204 ? null : res.json();
  };
  return {
    forge: "github",
    async labels() { const all = []; for (let p = 1; ; p++) { const page = await call("GET", `/labels?per_page=100&page=${p}`); all.push(...page); if (page.length < 100) return all; } },
    create: (l) => call("POST", "/labels", { name: l.name, color: l.color, description: l.description }),
    update: (l) => call("PATCH", `/labels/${encodeURIComponent(l.name)}`, { color: l.color, description: l.description }),
    async issues() { const all = []; for (let p = 1; ; p++) { const page = await call("GET", `/issues?state=all&per_page=100&page=${p}`); all.push(...page.filter((i) => !i.pull_request)); if (page.length < 100) return all; } },
    async pulls() { const all = []; for (let p = 1; ; p++) { const page = await call("GET", `/pulls?state=all&per_page=100&page=${p}`); all.push(...page); if (page.length < 100) return all; } },
    issueLabels: (i) => i.labels.map((l) => l.name),
    addLabels: (i, labels) => call("POST", `/issues/${i.number}/labels`, { labels }),
    number: (i) => i.number,
  };
}

export function gitlabClient({ api = process.env.FORGE_GITLAB_API ?? "https://gitlab.com", project = process.env.FORGE_GITLAB_PROJECT ?? "86398765", token = process.env.GITLAB_TOKEN ?? "", fetchImpl = globalThis.fetch } = {}) {
  const call = async (method, path, body) => {
    const res = await fetchImpl(`${api}/api/v4/projects/${project}${path}`, { method, headers: { ...(token ? { "private-token": token } : {}), "content-type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) });
    if (!res.ok) throw new Error(`GitLab ${method} ${path}: ${res.status}`);
    return res.json();
  };
  return {
    forge: "gitlab",
    async labels() { const all = []; for (let p = 1; ; p++) { const page = await call("GET", `/labels?per_page=100&page=${p}`); all.push(...page); if (page.length < 100) return all; } },
    create: (l) => call("POST", "/labels", { name: l.name, color: `#${l.color}`, description: l.description }),
    update: (l) => call("PUT", `/labels/${encodeURIComponent(l.name)}`, { color: `#${l.color}`, description: l.description }),
    async issues() { const all = []; for (let p = 1; ; p++) { const page = await call("GET", `/issues?scope=all&per_page=100&page=${p}`); all.push(...page); if (page.length < 100) return all; } },
    issueLabels: (i) => i.labels,
    addLabels: (i, labels) => call("PUT", `/issues/${i.iid}`, { add_labels: labels.join(",") }),
    number: (i) => i.iid,
  };
}

export async function syncDefs(client, { apply = false } = {}) {
  const plan = planDefs(await client.labels(), definitions(client.forge));
  if (apply) { for (const l of plan.create) await client.create(l); for (const l of plan.update) await client.update(l); }
  return plan;
}

/** Bug-Akten laden: { nummer, frontmatter }. */
export function readBugs(dir) {
  return readdirSync(dir).filter((f) => /^bug-\d+/.test(f)).map((f) => ({ nummer: Number(f.match(/^bug-(\d+)/)[1]), frontmatter: parseFrontmatter(readFileSync(join(dir, f), "utf8")) })).filter((b) => b.frontmatter);
}

/** Issues: BUG-NNNN → Akte, EPIC-Pn → Epic (Titel); ergänzt nur fehlende Labels. */
export async function syncBugLabels(client, bugs, { apply = false } = {}) {
  const akten = new Map(bugs.map((b) => [b.nummer, b.frontmatter]));
  const changes = [];
  for (const issue of await client.issues()) {
    const have = new Set(client.issueLabels(issue).map((l) => l.toLowerCase()));
    const missing = labelsForIssueTitle(issue.title, akten, client.forge).filter((l) => !have.has(l.toLowerCase()));
    if (!missing.length) continue;
    changes.push({ number: client.number(issue), add: missing });
    if (apply) await client.addLabels(issue, missing);
  }
  return changes;
}

/** PR-Labels aus dem Titel setzen (nur hinzufügen; Titel ohne Notation → nichts). */
export async function labelPr(client, number, title) {
  const add = labelsForPrTitle(title);
  if (add.length) await client.addLabels({ number }, add);
  return add;
}

/** Formular-Labels setzen (nur hinzufügen). */
export async function labelIssueForm(client, number, body) {
  const add = labelsForIssueForm(body);
  if (add.length) await client.addLabels({ number }, add);
  return add;
}

/** Bestehende PRs nachlabeln; nur fehlende Labels, PRs ohne Notation bleiben unberührt. */
export async function syncPrLabels(client, { apply = false, pauseMs = 0 } = {}) {
  const changes = [];
  for (const pr of await client.pulls()) {
    const have = new Set(client.issueLabels(pr).map((l) => l.toLowerCase()));
    const add = labelsForPrTitle(pr.title).filter((l) => !have.has(l.toLowerCase()));
    if (!add.length) continue;
    changes.push({ number: pr.number, add });
    if (apply) { await client.addLabels(pr, add); if (pauseMs) await new Promise((r) => setTimeout(r, pauseMs)); }
  }
  return changes;
}

async function main() {
  const [cmd, ...flags] = process.argv.slice(2);
  if (cmd === "prs") {
    const ch = await syncPrLabels(githubClient(), { apply: flags.includes("--apply"), pauseMs: 1500 });
    console.log(`github: ${ch.length} PRs bekommen Labels${flags.includes("--apply") ? "" : " (Trockenlauf)"}`);
    return;
  }
  if (cmd === "issue") {
    const number = Number(flags[flags.indexOf("--number") + 1]);
    if (!Number.isInteger(number) || number < 1) { console.error("Aufruf: forge-labels.mjs issue --number N (Body in ISSUE_BODY)"); process.exit(2); }
    console.log(`Issue #${number}: ${(await labelIssueForm(githubClient(), number, process.env.ISSUE_BODY ?? "")).join(", ") || "keine Formularwerte"}`);
    return;
  }
  if (cmd === "pr") {
    const arg = (n) => flags[flags.indexOf(n) + 1];
    const number = Number(arg("--number"));
    if (!Number.isInteger(number) || number < 1) { console.error("Aufruf: forge-labels.mjs pr --number N --title T"); process.exit(2); }
    console.log(`PR #${number}: ${(await labelPr(githubClient(), number, arg("--title") ?? "")).join(", ") || "keine Notation im Titel"}`);
    return;
  }
  const apply = flags.includes("--apply");
  const root = dirname(dirname(fileURLToPath(import.meta.url)));
  const only = flags.find((f) => f.startsWith("--forge="))?.slice(8);
  const clients = [githubClient(), gitlabClient()].filter((c) => !only || c.forge === only);
  if (cmd !== "defs" && cmd !== "bugs") { console.error("Aufruf: forge-labels.mjs defs|bugs [--apply] [--forge=github|gitlab]"); process.exit(2); }
  for (const c of clients) {
    if (cmd === "defs") { const p = await syncDefs(c, { apply }); console.log(`${c.forge}: ${p.create.length} neu, ${p.update.length} angepasst${apply ? "" : " (Trockenlauf)"}`); }
    else { const ch = await syncBugLabels(c, readBugs(join(root, "bugs")), { apply }); console.log(`${c.forge}: ${ch.length} Issues bekommen Labels${apply ? "" : " (Trockenlauf)"}`); for (const x of ch.slice(0, 5)) console.log(`  #${x.number} +${x.add.join(", ")}`); }
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().catch((e) => { console.error(e.message); process.exit(1); });
