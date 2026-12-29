#!/usr/bin/env node
// Abschluss-Wächter (Nutzerauftrag 02.12.2026): „fertig" ist ein Exit-Code, kein Urteil.
//
// Ein Pull Request gilt erst als abgeschlossen, wenn seine Checks auf dem aktuellen Head
// grün sind (Required UND informative — ein roter e2e-pr ist kein Pass). Eine Aufgabe im
// Epic wird erst mit Beleg abgehakt (Regel K3 in scripts/epic-status.mjs): „Beleg: <PR-URL>
// @<Merge-SHA>". agenten schreiben den Beleg nicht selbst — das tut `tick` nach dem Merge.
// Kein LLM: gh + git, deterministisch, JSON-Ausgabe.
//
//   node scripts/finish-gate.mjs check --pr <N> [--allow-failed name,…] [--ignore name,…] [--json]
//   node scripts/finish-gate.mjs merge --pr <N> [--allow-failed name,…] [--pending-ok]
//                                                                         check, dann Auto-Merge; --pending-ok:
//                                                                         noch laufende Checks sind kein Fehler (Exit 0)
//   node scripts/finish-gate.mjs tick  --pr <N> --epic P96 --tasks T96.4,T96.5
//                                                                         Docs-PR mit Beleg-Zeilen, Auto-Merge
//
// Exit 0 = fertig; 1 = missing-Liste (abarbeiten, dann wieder aufrufen); 2 = Aufruf falsch.
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/** gh-Programm — zur Aufrufzeit gelesen, Tests zeigen es auf eine Attrappe (FINISH_GATE_GH). */
const GH = () => process.env.FINISH_GATE_GH ?? "gh";
/** npm für den `npm ci` im Wegwerf-Worktree — Tests zeigen es auf eine Attrappe (FINISH_GATE_NPM). */
const NPM = () => process.env.FINISH_GATE_NPM ?? "npm";
export const REQUIRED_CHECK = "verify";

/**
 * Ausgabe eines fehlgeschlagenen Kommandos: je Kanal die letzten 20 Zeilen. Ein roter pre-push-Hook
 * schreibt seine Ursache (tsc, depcruise) nach stdout und ans Ende — git meldet danach nur
 * „failed to push some refs“. Kommt gar keine Ausgabe, steht der Spawn-Fehler da. Nichts als die
 * Ausgabe des Kommandos selbst.
 */
function lastLines(res) {
  const out = [res.stdout, res.stderr].map((s) => (s ?? "").trim().split("\n").slice(-20).join("\n")).filter(Boolean).join("\n");
  return out || res.error?.message || "";
}

/** `gh … --json` als Objekt; wirft mit der Fehlerzeile von gh. */
function ghJson(args) {
  const res = spawnSync(GH(), args, { encoding: "utf8" });
  if (res.status !== 0) throw new Error(`gh ${args.slice(0, 2).join(" ")}: ${(res.stderr || res.stdout).trim().split("\n")[0]}`);
  return JSON.parse(res.stdout);
}

function gh(args) {
  const res = spawnSync(GH(), args, { encoding: "utf8" });
  if (res.status !== 0) throw new Error(`gh ${args.slice(0, 2).join(" ")}: ${lastLines(res)}`);
  return res.stdout.trim();
}

/**
 * `gh pr merge` scheitert mit „Base branch was modified“, wenn main sich im Moment des Merges
 * bewegt (viele PRs gleichzeitig) — der PR war grün, nur der Zeitpunkt war schlecht. Das ist
 * ein Wiederholungsfall, kein Urteil: neu versuchen, jeden anderen Fehler sofort weiterreichen.
 */
function ghMergeRetry(args, tries = 5) {
  const waitMs = Number(process.env.FINISH_GATE_RETRY_MS ?? 4000);
  for (let i = 1; ; i++) {
    try {
      return gh(args);
    } catch (err) {
      if (i >= tries || !/Base branch was modified/i.test(String(err.message))) throw err;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, waitMs * i);
    }
  }
}

/**
 * `gh pr merge`-Argumente. BUG-0412: Das Löschen des Zweigs über die API schließt jeden offenen PR, der auf
 * ihn zielt (gestapelte PRs) — und ein geschlossener PR mit gelöschter Basis lässt sich weder wieder öffnen
 * noch umhängen. Hat der Zweig offene abhängige PRs (oder ist das nicht feststellbar), bleibt er stehen.
 */
export function mergeArgs(prNumber, headRef) {
  const args = ["pr", "merge", String(prNumber), "--auto", "--merge"];
  let free = false;
  if (headRef) {
    try {
      const open = JSON.parse(gh(["pr", "list", "--base", headRef, "--state", "open", "--json", "number"]));
      free = Array.isArray(open) && open.length === 0;
    } catch {
      free = false;
    }
  }
  return free ? [...args, "--delete-branch"] : args;
}

function git(cwd, args) {
  const res = spawnSync("git", args, { cwd, encoding: "utf8" });
  if (res.status !== 0) throw new Error(`git ${args[0]}: ${lastLines(res)}`);
  return res.stdout.trim();
}

const PR_FIELDS = "number,url,title,state,baseRefName,headRefName,headRefOid,mergeable,mergeStateStatus,statusCheckRollup,mergeCommit";

/**
 * Das Urteil über einen PR — rein, aus dem `gh pr view`-Objekt. Jede Check-Zeile zählt:
 * FAILURE blockiert (außer in allowFailed), Ausstehendes blockiert, SKIPPED gilt nicht.
 */
export function evaluatePr(pr, { allowFailed = [], ignore = [] } = {}) {
  const missing = [];
  if (pr.state !== "OPEN") missing.push({ check: "state", detail: `PR ist ${pr.state}, nicht offen` });
  if (pr.baseRefName !== "main") missing.push({ check: "base", detail: `Basis ist ${pr.baseRefName}, nicht main` });
  if (pr.mergeable !== "MERGEABLE") missing.push({ check: "mergeable", detail: `Mergebarkeit: ${pr.mergeable} (${pr.mergeStateStatus ?? "?"})` });
  // gh meldet einen laufenden Check mit conclusion "" — wie null behandeln, sonst gilt er als „übersprungen“
  // (erster Live-Lauf des automerge-Workflows an #704). `ignore` nimmt Check-Zeilen ganz heraus —
  // der Workflow ignoriert damit seinen eigenen Check, der während der Prüfung immer ausstehend ist.
  const checks = (pr.statusCheckRollup ?? [])
    .map((c) => ({ name: c.name ?? c.context, conclusion: c.conclusion || c.state || null, url: c.detailsUrl ?? c.targetUrl }))
    .filter((c) => !ignore.includes(c.name));
  // Der Required-Check muss da UND erfolgreich sein — übersprungen (SKIPPED/NEUTRAL) ist kein Grün.
  const required = checks.find((c) => c.name === REQUIRED_CHECK);
  if (!required) missing.push({ check: REQUIRED_CHECK, detail: `${REQUIRED_CHECK} fehlt im Check-Rollup` });
  else if (required.conclusion !== "SUCCESS" && required.conclusion !== "FAILURE" && required.conclusion !== "CANCELLED" && required.conclusion !== "TIMED_OUT" && required.conclusion !== null && required.conclusion !== undefined)
    missing.push({ check: REQUIRED_CHECK, detail: `${REQUIRED_CHECK} ${required.conclusion} — übersprungen ist kein Grün` });
  for (const c of checks) {
    if (c.conclusion === "SUCCESS" || c.conclusion === "SKIPPED" || c.conclusion === "NEUTRAL") continue;
    if (c.conclusion === "FAILURE" || c.conclusion === "CANCELLED" || c.conclusion === "TIMED_OUT") {
      if (!allowFailed.includes(c.name)) missing.push({ check: c.name, detail: `${c.conclusion}: ${c.url ?? ""}`.trim() });
      continue;
    }
    missing.push({ check: c.name, detail: `läuft noch (${c.conclusion ?? "pending"})` });
  }
  const pendingOnly = missing.length > 0 && missing.every((m) => m.detail.startsWith("läuft noch") || m.check === "mergeable" && m.detail.startsWith("Mergebarkeit: UNKNOWN"));
  return { ok: missing.length === 0, pendingOnly, pr: { number: pr.number, url: pr.url, headSha: pr.headRefOid, headRef: pr.headRefName }, missing, checks };
}

export function check(prNumber, opts = {}) {
  let pr = ghJson(["pr", "view", String(prNumber), "--json", PR_FIELDS]);
  // GitHub berechnet die Mergebarkeit träge; direkt nach einem Push kommt erst UNKNOWN. Einmal nachfragen.
  if (pr.mergeable === "UNKNOWN") {
    spawnSync(process.execPath, ["-e", "setTimeout(() => {}, 3000)"]);
    pr = ghJson(["pr", "view", String(prNumber), "--json", PR_FIELDS]);
  }
  return evaluatePr(pr, opts);
}

/** Beleg-Zeile im Epic: `- [ ] **T96.4** …` → `- [x] **T96.4** … Beleg: <url> @<sha>`. */
export function tickLines(text, tasks, evidence) {
  const lines = text.split("\n");
  const done = [];
  for (const task of tasks) {
    const re = new RegExp(`^(\\s*- )\\[( |x)\\](\\s+\\*\\*${task.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\*\\*)(.*)$`);
    let found = false;
    for (let i = 0; i < lines.length; i++) {
      const m = re.exec(lines[i]);
      if (!m) continue;
      found = true;
      const rest = m[4].replace(/\s*Beleg: \S+ @[0-9a-f]{40}.*$/, "");
      lines[i] = `${m[1]}[x]${m[3]}${rest} Beleg: ${evidence.url} @${evidence.sha}`;
      done.push(task);
      break;
    }
    if (!found) throw new Error(`Aufgabe ${task} nicht als Checkbox-Zeile im Epic`);
  }
  return { text: lines.join("\n"), done };
}

function epicFile(root, id) {
  const re = new RegExp(`^EPIC-${id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}-.+\\.md$`);
  const walk = (d, prefix) => readdirSync(d).flatMap((n) => {
    const rel = prefix ? `${prefix}/${n}` : n;
    return statSync(join(d, n)).isDirectory() ? walk(join(d, n), rel) : re.test(n) ? [rel] : [];
  });
  const hit = walk(join(root, "epics"), "").find(Boolean);
  if (!hit) throw new Error(`keine Epic-Datei für ${id} in epics/`);
  return join("epics", hit);
}

/**
 * Nach dem Merge: Beleg-Zeilen im Epic, als eigener Docs-PR von origin/main — in einem
 * Wegwerf-Worktree, damit das Checkout des Aufrufers unberührt bleibt. Stand und Epic-Datei
 * kommen beide aus diesem Worktree.
 */
export function tick({ pr: prNumber, epic, tasks, cwd = process.cwd() }) {
  const pr = ghJson(["pr", "view", String(prNumber), "--json", "number,url,title,state,mergeCommit"]);
  if (pr.state !== "MERGED") throw new Error(`PR #${prNumber} ist ${pr.state} — Beleg erst nach Merge`);
  const evidence = { url: pr.url, sha: pr.mergeCommit.oid };
  const root = git(cwd, ["rev-parse", "--show-toplevel"]);

  const branch = `docs/beleg-${epic.toLowerCase()}-pr-${prNumber}`;
  const dir = mkdtempSync(join(tmpdir(), "finish-gate-"));
  let created = false;
  try {
    git(root, ["fetch", "--quiet", "origin", "main"]);
    git(root, ["worktree", "add", "--quiet", "--detach", dir, "origin/main"]);
    // Die Epic-Datei kommt aus dem Wegwerf-Worktree, also von origin/main — nie aus dem Checkout des
    // Aufrufers. Das kann hinter main liegen, und der Beleg-PR nähme dann anderen Aufgaben ihren
    // schon gesetzten Beleg. Erst lesen, dann den Ast anlegen: eine unbekannte Aufgabe hinterlässt nichts.
    const file = epicFile(dir, epic);
    const { text, done } = tickLines(readFileSync(join(dir, file), "utf8"), tasks, evidence);
    git(dir, ["switch", "--quiet", "-c", branch]);
    created = true;
    writeFileSync(join(dir, file), text);
    git(dir, ["add", file]);
    // Bis drei Aufgaben stehen namentlich im Titel, sonst die Anzahl — die Zusammenfassung
    // bleibt unter 100 Zeichen (commit-msg-Hook), die Liste steht im Body.
    const titel = done.length > 3 ? `${done.length} Aufgaben` : done.join(", ");
    git(dir, ["commit", "--quiet", "-m", `. d epic-${epic.toLowerCase()}: Beleg für ${titel} nach Merge von PR #${prNumber}\n\nAufgaben: ${done.join(", ")}\n\nCo-Authored-By: finish-gate <noreply@ancientvoid.local>`]);
    // Der pre-push-Hook fährt lint, typecheck, check:arch und check:di — dafür braucht der Wegwerf-Worktree
    // eigene Abhängigkeiten. Ein geliehener Symlink zeigt mit seinen Workspace-Links in den Arbeitsbaum
    // des Aufrufers, und Typecheck und check:arch sehen dort jede Klasse doppelt (BUG-0364). Nie --no-verify.
    if (!existsSync(join(dir, "node_modules"))) {
      const res = spawnSync(NPM(), ["ci", "--no-audit", "--no-fund"], { cwd: dir, encoding: "utf8" });
      if (res.status !== 0) throw new Error(`npm ci: ${lastLines(res)}`);
    }
    git(dir, ["push", "--quiet", "-u", "origin", branch]);
    const url = gh(["pr", "create", "--base", "main", "--head", branch, "--title", `. d epic-${epic.toLowerCase()}: Beleg für ${titel} nach Merge von PR #${prNumber}`, "--body", `Setzt den Beleg für ${done.map((t) => `**${t}**`).join(", ")} aus PR #${prNumber} (Merge ${evidence.sha}). Erstellt von \`scripts/finish-gate.mjs tick\` — die Checkbox ist Ausgabe des Gates, nicht des Agenten.`]);
    gh(["pr", "merge", String(url.split("/").pop()), "--auto", "--merge", "--delete-branch"]);
    return { ok: true, tasks: done, evidence, docsPr: url };
  } finally {
    spawnSync("git", ["worktree", "remove", "--force", dir], { cwd: root, encoding: "utf8" });
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    // Kommt der Push nicht durch, bleibt der Beleg unveröffentlicht — dann gehört der Ast auch nicht ins
    // Repo des Aufrufers, und ein Wiederholungsaufruf scheitert sonst an „branch already exists“.
    if (created) spawnSync("git", ["branch", "--quiet", "-D", branch], { cwd: root, encoding: "utf8" });
  }
}

function parse(args) {
  const flag = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
  const command = args[0];
  const pr = Number(flag("--pr"));
  if (!["check", "merge", "tick"].includes(command) || !Number.isInteger(pr)) return null;
  return {
    command,
    pr,
    epic: flag("--epic"),
    tasks: (flag("--tasks") ?? "").split(",").map((t) => t.trim()).filter(Boolean),
    allowFailed: (flag("--allow-failed") ?? "").split(",").map((t) => t.trim()).filter(Boolean),
    ignore: (flag("--ignore") ?? "").split(",").map((t) => t.trim()).filter(Boolean),
    json: args.includes("--json"),
    pendingOk: args.includes("--pending-ok"),
  };
}

function main() {
  const opts = parse(process.argv.slice(2));
  if (!opts) {
    console.error("Aufruf: finish-gate check|merge --pr <N> [--allow-failed a,b] [--json] | tick --pr <N> --epic P96 --tasks T96.4,T96.5");
    process.exitCode = 2;
    return;
  }
  try {
    if (opts.command === "tick") {
      if (!opts.epic || opts.tasks.length === 0) throw new Error("tick braucht --epic und --tasks");
      console.log(JSON.stringify(tick(opts)));
      return;
    }
    const r = check(opts.pr, { allowFailed: opts.allowFailed, ignore: opts.ignore });
    if (opts.json) console.log(JSON.stringify(r, null, 2));
    else if (r.ok) console.log(`finish-gate: PR #${r.pr.number} ist fertig — Head ${r.pr.headSha.slice(0, 8)}, ${r.checks.length} Checks grün`);
    else {
      console.error(`finish-gate: PR #${r.pr.number} ist NICHT fertig (Head ${r.pr.headSha.slice(0, 8)}):`);
      for (const m of r.missing) console.error(`  - ${m.check}: ${m.detail}`);
    }
    if (r.ok && opts.command === "merge") {
      ghMergeRetry(mergeArgs(r.pr.number, r.pr.headRef));
      console.log(`finish-gate: Auto-Merge eingestellt für PR #${r.pr.number}`);
    } else if (!r.ok && r.pendingOnly && opts.pendingOk) {
      if (!opts.json) console.log(`finish-gate: PR #${r.pr.number} wartet auf ${r.missing.length} Check(s) — Head ${r.pr.headSha.slice(0, 8)}`);
    } else if (!r.ok) process.exitCode = 1;
  } catch (err) {
    fail(err);
  }
}

function fail(err) {
  console.error(`finish-gate: ${err instanceof Error ? err.message : String(err)}`);
  process.exitCode = 1;
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) main();
