#!/usr/bin/env node
// Label-Taxonomie für GitHub UND GitLab aus einer Quelle (docs/issues.md §Labels).
//
//   node scripts/forge-labels.mjs defs  [--apply]          Label-Definitionen anlegen/angleichen
//   node scripts/forge-labels.mjs bugs  [--apply]          Issue-Labels aus bugs/*.md (severity, area) nachziehen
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

const GROUPS = {
  type: { color: "1d76db", values: { bug: "Produkt-Defekt", enhancement: "Neue Fähigkeit oder Verbesserung", epic: "Epic-Phase (EPIC-Pn)", "ci-bug": "Fehler der CI/Nightly-Läufe" } },
  severity: { color: "d93f0b", values: { S1: "Datenverlust/Sicherheit/Totalausfall", S2: "Kernfunktion gestört", S3: "Einschränkung mit Umweg", S4: "Kosmetik" } },
  area: { color: "0e8a16", values: Object.fromEntries(["pwa", "core", "server", "adapters", "e2e", "hub", "workers", "tests", "ops", "ci", "workspace", "scripts", "loops", "hubctl"].map((a) => [a, `Bereich ${a}`])) },
};
const SEVERITY_COLORS = { S1: "b60205", S2: "d93f0b", S3: "fbca04", S4: "c5def5" };
// Altlabels bleiben unverändert (Templates, Bridge, Automerge hängen daran).
const LEGACY = [["bug", "d73a4a", "Something isn't working"], ["enhancement", "a2eeef", "New feature or request"], ["session", "5319e7", "Issue-Session-Bridge (ADR-0094)"], ["automerge", "0e8a16", "Merge nur über finish-gate"]];

/** Name je Forge. */
export const labelName = (forge, group, value) => `${group}${forge === "gitlab" ? "::" : ": "}${value}`;

/** Alle Soll-Labels als { name, color, description } je Forge. */
export function definitions(forge) {
  const out = LEGACY.map(([name, color, description]) => ({ name, color, description }));
  for (const [group, { color, values }] of Object.entries(GROUPS)) {
    if (group === "type") continue; // bug/enhancement bleiben flach; epic/ci-bug/documentation unten
    for (const [value, description] of Object.entries(values)) out.push({ name: labelName(forge, group, value), color: group === "severity" ? SEVERITY_COLORS[value] : color, description });
  }
  for (const [value, description] of Object.entries(GROUPS.type.values)) if (!out.some((l) => l.name === value)) out.push({ name: labelName(forge, "type", value), color: GROUPS.type.color, description });
  return out;
}

/** Soll-Labels einer Bug-Akte (nur Gruppen, die es gibt; unbekannte Werte werden ignoriert). */
export function labelsForBug(frontmatter, forge = "github") {
  const labels = ["bug"];
  const severity = String(frontmatter?.severity ?? "").trim().toUpperCase();
  if (severity in SEVERITY_COLORS) labels.push(labelName(forge, "severity", severity));
  for (const area of String(frontmatter?.area ?? "").split(",").map((a) => a.trim())) if (area in GROUPS.area.values) labels.push(labelName(forge, "area", area));
  return labels;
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
    const res = await fetchImpl(`${api}/repos/${repo}${path}`, { method, headers: { accept: "application/vnd.github+json", ...(token ? { authorization: `Bearer ${token}` } : {}), "content-type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) });
    if (!res.ok) throw new Error(`GitHub ${method} ${path}: ${res.status}`);
    return res.status === 204 ? null : res.json();
  };
  return {
    forge: "github",
    async labels() { const all = []; for (let p = 1; ; p++) { const page = await call("GET", `/labels?per_page=100&page=${p}`); all.push(...page); if (page.length < 100) return all; } },
    create: (l) => call("POST", "/labels", { name: l.name, color: l.color, description: l.description }),
    update: (l) => call("PATCH", `/labels/${encodeURIComponent(l.name)}`, { color: l.color, description: l.description }),
    async issues() { const all = []; for (let p = 1; ; p++) { const page = await call("GET", `/issues?state=all&per_page=100&page=${p}`); all.push(...page.filter((i) => !i.pull_request)); if (page.length < 100) return all; } },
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

/** Issues ↔ Akten: Zuordnung über BUG-NNNN im Titel; ergänzt nur fehlende Labels. */
export async function syncBugLabels(client, bugs, { apply = false } = {}) {
  const byNr = new Map(bugs.map((b) => [b.nummer, b]));
  const changes = [];
  for (const issue of await client.issues()) {
    const m = String(issue.title).match(/BUG-(\d{4})/);
    const bug = m && byNr.get(Number(m[1]));
    if (!bug) continue;
    const have = new Set(client.issueLabels(issue).map((l) => l.toLowerCase()));
    const missing = labelsForBug(bug.frontmatter, client.forge).filter((l) => !have.has(l.toLowerCase()));
    if (!missing.length) continue;
    changes.push({ number: client.number(issue), add: missing });
    if (apply) await client.addLabels(issue, missing);
  }
  return changes;
}

async function main() {
  const [cmd, ...flags] = process.argv.slice(2);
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
