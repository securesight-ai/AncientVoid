import { describe, it, expect, beforeAll, beforeEach, afterEach } from "vitest";
import { fileURLToPath } from "node:url";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { evaluatePr, tickLines, tick } from "./finish-gate.mjs";
import { evaluateChecks } from "../packages/loops/ralph-hub/src/github.ts";
import { classifyEpicText } from "./epic-status.mjs";

// Abschluss-Wächter: „fertig" ist ein Exit-Code. Die Urteilsfunktion ist rein; `tick` fährt
// gegen eine gh-Attrappe und ein lokales Bare-Repo (kein Netz).

const SHA = "0123456789abcdef0123456789abcdef01234567";
const pr = (checks, extra = {}) => ({ number: 7, url: "https://github.test/o/r/pull/7", headRefName: "feat/a", headRefOid: SHA, state: "OPEN", baseRefName: "main", mergeable: "MERGEABLE", mergeStateStatus: "CLEAN", statusCheckRollup: checks, ...extra });
const ok = (name) => ({ name, conclusion: "SUCCESS", detailsUrl: `https://github.test/o/r/actions/runs/1/job/${name.length}` });

describe("finish-gate check — jede Check-Zeile zählt", () => {
  it("Required und informative Checks grün: fertig", () => {
    expect(evaluatePr(pr([ok("verify"), ok("e2e-pr"), ok("e2e-scope")]))).toMatchObject({ ok: true, missing: [] });
  });

  it("ein roter informativer Check (e2e-pr) ist kein Pass — #669 ging so durch", () => {
    const r = evaluatePr(pr([ok("verify"), { name: "e2e-pr", conclusion: "FAILURE", detailsUrl: "https://github.test/o/r/actions/runs/1/job/2" }]));
    expect(r.ok).toBe(false);
    expect(r.missing).toEqual([{ check: "e2e-pr", detail: "FAILURE: https://github.test/o/r/actions/runs/1/job/2" }]);
  });

  it("Ausstehendes, Konflikt, andere Basis, geschlossen: jeweils benannt; SKIPPED zählt nicht", () => {
    expect(evaluatePr(pr([{ name: "verify", status: "IN_PROGRESS", conclusion: null }])).missing).toEqual([{ check: "verify", detail: "läuft noch (pending)" }]);
    expect(evaluatePr(pr([ok("verify")], { mergeable: "CONFLICTING", mergeStateStatus: "DIRTY" })).missing).toEqual([{ check: "mergeable", detail: "Mergebarkeit: CONFLICTING (DIRTY)" }]);
    expect(evaluatePr(pr([ok("verify")], { baseRefName: "ci/full-suite" })).missing).toEqual([{ check: "base", detail: "Basis ist ci/full-suite, nicht main" }]);
    expect(evaluatePr(pr([ok("verify")], { state: "MERGED" })).missing).toEqual([{ check: "state", detail: "PR ist MERGED, nicht offen" }]);
    expect(evaluatePr(pr([ok("verify"), { name: "e2e-pr-shards (3)", conclusion: "SKIPPED" }])).ok).toBe(true);
  });

  it("ein laufender Check kommt von gh mit conclusion \"\" — das ist ausstehend, nicht übersprungen (#704)", () => {
    const r = evaluatePr(pr([{ name: "verify", conclusion: "" }, { name: "e2e-pr", conclusion: "" }]));
    expect(r.missing).toEqual([{ check: "verify", detail: "läuft noch (pending)" }, { check: "e2e-pr", detail: "läuft noch (pending)" }]);
    expect(r.pendingOnly).toBe(true);
  });

  it("--ignore nimmt Check-Zeilen ganz heraus — der Workflow lässt seinen eigenen `gate` beiseite", () => {
    expect(evaluatePr(pr([ok("verify"), { name: "gate", conclusion: null }]), { ignore: ["gate"] }).ok).toBe(true);
    expect(evaluatePr(pr([ok("verify"), { name: "gate", conclusion: null }])).ok).toBe(false);
  });

  it("verify fehlt im Rollup: fertig gibt es nicht; --allow-failed ist ein benannter Ausnahmeantrag", () => {
    expect(evaluatePr(pr([ok("e2e-pr")])).missing).toEqual([{ check: "verify", detail: "verify fehlt im Check-Rollup" }]);
    expect(evaluatePr(pr([ok("verify"), { name: "e2e-pr", conclusion: "FAILURE" }]), { allowFailed: ["e2e-pr"] }).ok).toBe(true);
  });
});

describe("finish-gate ↔ Hub-Gate — eine Regel, gleiche Urteile", () => {
  const hub = (roll) => {
    const checks = roll.map((c) => ({ name: c.name, result: c.conclusion === null ? "pending" : c.conclusion === "SUCCESS" ? "success" : c.conclusion === "SKIPPED" ? "neutral" : "failed" }));
    return evaluateChecks(checks, ["verify"]);
  };
  const rolls = [
    [ok("verify"), ok("e2e-pr"), ok("e2e-scope")],
    [ok("verify"), { name: "e2e-pr", conclusion: "FAILURE" }],
    [ok("verify"), { name: "e2e-pr", conclusion: null }],
    [{ name: "verify", conclusion: "SKIPPED" }, ok("e2e-pr")],
    [ok("verify")],
  ];
  it("grün / rot / ausstehend / übersprungen: evaluatePr und evaluateChecks kommen zum selben Schluss", () => {
    const expected = ["green", "red", "pending", "red", "green"];
    rolls.forEach((roll, i) => {
      const gate = evaluatePr(pr(roll));
      const h = hub(roll);
      expect(h.state, `Rolle ${i}`).toBe(expected[i]);
      expect(gate.ok, `Rolle ${i}: Wächter ok`).toBe(expected[i] === "green");
      if (expected[i] === "pending") expect(gate.pendingOnly).toBe(true);
    });
  });
  it("gemischte Rolle: ein roter Check neben ausstehenden ist kein „wartet nur“", () => {
    expect(evaluatePr(pr([{ name: "verify", conclusion: null }, { name: "e2e-pr", conclusion: "FAILURE" }])).pendingOnly).toBe(false);
  });
});

describe("finish-gate CLI — Exit-Codes mit gh-Attrappe", () => {
  const run = (args, roll, env = {}) => {
    const fake = pr(roll);
    const res = spawnSync(process.execPath, [join(dirname(fileURLToPath(import.meta.url)), "finish-gate.mjs"), ...args], {
      encoding: "utf8",
      env: { ...process.env, FINISH_GATE_GH: process.env.FINISH_GATE_GH ?? "", FAKE_PR_JSON: JSON.stringify(fake), ...env },
    });
    return { code: res.status, out: res.stdout + res.stderr };
  };
  let ghBin;
  beforeAll(() => {
    // Attrappe ohne Zustand: gibt FAKE_PR_JSON zurück (Prüfstand der CLI, kein Netz).
    const dir = mkdtempSync(join(tmpdir(), "finish-gate-cli-"));
    ghBin = join(dir, "gh");
    writeFileSync(ghBin, "#!/usr/bin/env node\nconsole.log(process.env.FAKE_PR_JSON ?? \"{}\");\n");
    execFileSync("chmod", ["+x", ghBin]);
  });
  it("--pending-ok: ausstehende Checks sind Exit 0, rote Exit 1, grün Exit 0, übersprungener verify Exit 1", () => {
    process.env.FINISH_GATE_GH = ghBin;
    try {
      expect(run(["check", "--pr", "7"], [{ name: "verify", conclusion: null }]).code).toBe(1);
      expect(run(["check", "--pr", "7", "--pending-ok"], [{ name: "verify", conclusion: null }]).code).toBe(0);
      expect(run(["check", "--pr", "7", "--pending-ok"], [ok("verify"), { name: "e2e-pr", conclusion: "FAILURE" }]).code).toBe(1);
      expect(run(["check", "--pr", "7"], [ok("verify"), ok("e2e-pr")]).code).toBe(0);
      expect(run(["check", "--pr", "7"], [{ name: "verify", conclusion: "SKIPPED" }]).code).toBe(1);
      expect(run(["check", "--pr", "7"], [{ name: "verify", conclusion: "" }]).code).toBe(1);
      expect(run(["check", "--pr", "7", "--pending-ok"], [{ name: "verify", conclusion: "" }]).code).toBe(0);
      expect(run(["check", "--pr", "7", "--ignore", "gate"], [ok("verify"), { name: "gate", conclusion: "" }]).code).toBe(0);
    } finally {
      delete process.env.FINISH_GATE_GH;
    }
  });
});

describe("finish-gate merge — Wiederholung bei „Base branch was modified“", () => {
  const script = join(dirname(fileURLToPath(import.meta.url)), "finish-gate.mjs");
  const fakeGh = (failures, message) => {
    const dir = mkdtempSync(join(tmpdir(), "finish-gate-retry-"));
    const bin = join(dir, "gh");
    const counter = join(dir, "n");
    writeFileSync(counter, "0");
    writeFileSync(bin, `#!/usr/bin/env node
const fs = require("node:fs");
const a = process.argv.slice(2);
if (a[0] === "pr" && a[1] === "view") { console.log(process.env.FAKE_PR_JSON); process.exit(0); }
if (a[0] === "pr" && a[1] === "list") { console.log(process.env.FAKE_DEPENDENTS ?? "[]"); process.exit(0); }
const n = Number(fs.readFileSync(${JSON.stringify(counter)}, "utf8")) + 1;
fs.writeFileSync(${JSON.stringify(counter)}, String(n));
if (n <= ${failures}) { console.error(${JSON.stringify(message)}); process.exit(1); }
`);
    execFileSync("chmod", ["+x", bin]);
    return { bin, calls: () => Number(readFileSync(counter, "utf8")) };
  };
  const merge = (bin) => spawnSync(process.execPath, [script, "merge", "--pr", "7"], {
    encoding: "utf8",
    env: { ...process.env, FINISH_GATE_GH: bin, FINISH_GATE_RETRY_MS: "1", FAKE_PR_JSON: JSON.stringify(pr([ok("verify")])) },
  });

  it("main bewegt sich im Merge-Moment: neu versuchen, dann ist der Auto-Merge gestellt", () => {
    const g = fakeGh(2, "GraphQL: Base branch was modified. Review and try the merge again. (mergePullRequest)");
    const res = merge(g.bin);
    expect(res.status).toBe(0);
    expect(g.calls()).toBe(3);
  });

  it("BUG-0412: hat der Zweig einen offenen gestapelten PR (oder ist das unklar), bleibt er stehen — sonst wird er gelöscht", () => {
    const dir = mkdtempSync(join(tmpdir(), "finish-gate-stapel-"));
    const bin = join(dir, "gh");
    const log = join(dir, "merge.log");
    writeFileSync(bin, `#!/usr/bin/env node
const fs = require("node:fs");
const a = process.argv.slice(2);
if (a[0] === "pr" && a[1] === "view") { console.log(process.env.FAKE_PR_JSON); process.exit(0); }
if (a[0] === "pr" && a[1] === "list") { console.log(process.env.FAKE_DEPENDENTS); process.exit(0); }
fs.appendFileSync(${JSON.stringify(log)}, a.join(" ") + "\\n");
`);
    execFileSync("chmod", ["+x", bin]);
    const run = (dependents) => {
      rmSync(log, { force: true });
      const res = spawnSync(process.execPath, [script, "merge", "--pr", "7"], {
        encoding: "utf8",
        env: { ...process.env, FINISH_GATE_GH: bin, FAKE_PR_JSON: JSON.stringify(pr([ok("verify")])), FAKE_DEPENDENTS: dependents },
      });
      expect(res.status).toBe(0);
      return readFileSync(log, "utf8").trim();
    };
    expect(run(JSON.stringify([{ number: 9 }]))).toBe("pr merge 7 --auto --merge");
    expect(run("[]")).toBe("pr merge 7 --auto --merge --delete-branch");
    expect(run("kaputt")).toBe("pr merge 7 --auto --merge");
  });

  it("jeder andere gh-Fehler wird sofort weitergereicht, ohne Wiederholung", () => {
    const g = fakeGh(5, "GraphQL: Pull request is in clean status");
    const res = merge(g.bin);
    expect(res.status).not.toBe(0);
    expect(g.calls()).toBe(1);
  });
});

describe("finish-gate tick — Beleg-Zeilen, Vertrag mit Regel K3", () => {
  const epic = (lines) => `# EPIC-P9 — Test\n\n**Abschluss-Wächter:** finish-gate\n\n${lines.join("\n")}\n`;

  it("offene Aufgabe → [x] mit Beleg; schon gesetzter Beleg wird ersetzt, nicht verdoppelt", () => {
    const { text, done } = tickLines(epic(["- [ ] **T9.1** Erste Aufgabe **Loop:** x", "- [ ] **T9.2a** Zweite"]), ["T9.1", "T9.2a"], { url: "https://github.test/o/r/pull/7", sha: SHA });
    expect(done).toEqual(["T9.1", "T9.2a"]);
    expect(text).toContain(`- [x] **T9.1** Erste Aufgabe **Loop:** x Beleg: https://github.test/o/r/pull/7 @${SHA}`);
    expect(text).toContain(`- [x] **T9.2a** Zweite Beleg: https://github.test/o/r/pull/7 @${SHA}`);
    const again = tickLines(text, ["T9.1"], { url: "https://github.test/o/r/pull/8", sha: "a".repeat(40) }).text;
    expect(again.match(/Beleg:/g)).toHaveLength(2);
    expect(again).toContain(`**Loop:** x Beleg: https://github.test/o/r/pull/8 @${"a".repeat(40)}`);
  });

  it("die Task-Kennung ist ein exakter Treffer (kein Präfix): T9.2 passt nicht auf T9.2a; fehlt → Fehler", () => {
    expect(() => tickLines(epic(["- [ ] **T9.2a** Zweite"]), ["T9.2"], { url: "u", sha: SHA })).toThrow("nicht als Checkbox-Zeile");
    expect(() => tickLines(epic(["- [ ] **T9.1** x"]), ["T9.9"], { url: "u", sha: SHA })).toThrow("T9.9");
  });

  it("Vertrag mit K3: was tick schreibt, lässt check:epics grün — davor rot", () => {
    const before = epic(["- [x] **T9.1** vom Agenten selbst abgehakt"]);
    expect(classifyEpicText(before).withoutEvidence).toEqual([{ line: 5, task: "T9.1" }]);
    const after = tickLines(epic(["- [ ] **T9.1** Erste"]), ["T9.1"], { url: "https://github.test/o/r/pull/7", sha: SHA }).text;
    expect(classifyEpicText(after).withoutEvidence).toEqual([]);
  });
});

describe("finish-gate tick — Ende-zu-Ende gegen Attrappe und Bare-Repo", () => {
  let root;
  let origin;
  let ghBin;
  let npmBin;
  // Attrappe des pre-push-Hooks (lint, typecheck, check:arch, check:di): besteht nur mit einem echten
  // node_modules im eigenen Arbeitsbaum. FAKE_HOOK_ROT lässt ihn mehrzeilig nach stdout scheitern —
  // so endet ein roter Hook live, die Ursache steht am Ende.
  const hook = `#!/bin/sh
if [ -n "$FAKE_HOOK_ROT" ]; then
  i=0
  while [ "$i" -lt 29 ]; do i=$((i + 1)); echo "hook-zeile-$i"; done
  echo "hook: Ursache TS2322 — HubDatabase doppelt"
  exit 1
fi
[ -d node_modules ] && [ ! -L node_modules ] || { echo "hook: node_modules fehlt oder ist geliehen"; exit 1; }
`;
  const calls = () => (readFileSync(`${ghBin}.calls`, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l).join(" ")));
  const npmCalls = () => (existsSync(`${npmBin}.calls`) ? readFileSync(`${npmBin}.calls`, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);
  const git = (cwd, ...a) => execFileSync("git", a, { cwd, encoding: "utf8" }).trim();

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "finish-gate-"));
    origin = `${root}-origin.git`;
    git(root, "init", "-q", "--bare", "-b", "main", origin);
    const work = `${root}-seed`;
    mkdirSync(join(work, "epics"), { recursive: true });
    mkdirSync(join(work, ".githooks"));
    writeFileSync(join(work, "epics", "EPIC-P9-test.md"), "# EPIC-P9\n\n**Abschluss-Wächter:** finish-gate\n\n- [ ] **T9.1** Erste\n- [ ] **T9.2** Zweite\n");
    writeFileSync(join(work, ".githooks", "pre-push"), hook);
    execFileSync("chmod", ["+x", join(work, ".githooks", "pre-push")]);
    git(work, "init", "-q", "-b", "main");
    git(work, "config", "user.email", "t@t");
    git(work, "config", "user.name", "t");
    git(work, "add", "-A");
    git(work, "commit", "-q", "-m", ". d epics: seed");
    git(work, "remote", "add", "origin", origin);
    git(work, "push", "-q", "origin", "main");
    // Checkout des Aufrufers (schmutzig — muss unberührt bleiben), wie ein echter: mit Abhängigkeiten
    // und Hook-Pfad. Der relative Pfad gilt in jedem Worktree, der Hook läuft dort mit dessen Stand.
    git(root, "clone", "-q", origin, root);
    git(root, "config", "user.email", "t@t");
    git(root, "config", "user.name", "t");
    git(root, "config", "core.hooksPath", ".githooks");
    mkdirSync(join(root, "node_modules"));
    writeFileSync(join(root, "NOTIZ.txt"), "lokal, nicht committet");
    // gh-Attrappe
    ghBin = `${root}-gh`;
    writeFileSync(ghBin, `#!/usr/bin/env node
import { appendFileSync } from "node:fs";
const args = process.argv.slice(2);
appendFileSync("${ghBin}.calls", JSON.stringify(args) + "\\n");
if (args[0] === "pr" && args[1] === "view") console.log(process.env.FAKE_PR_JSON ?? JSON.stringify({ number: 7, url: "https://github.test/o/r/pull/7", title: "! F ralph: Dark-Lauf", state: process.env.FAKE_PR_STATE ?? "MERGED", mergeCommit: { oid: "${SHA}" }, baseRefName: "main", headRefOid: "b".repeat(40), mergeable: "MERGEABLE", statusCheckRollup: [] }));
else if (args[0] === "pr" && args[1] === "create" && process.env.FAKE_GH_ROT) { console.error("gh: Zeile 1"); console.error("gh: Ursache: Token darf den Ast nicht anlegen"); process.exit(1); }
else if (args[0] === "pr" && args[1] === "create") console.log("https://github.test/o/r/pull/8");
else if (args[0] === "pr" && args[1] === "merge") console.log("");
else { console.error("fake: " + args.join(" ")); process.exit(1); }
`);
    execFileSync("chmod", ["+x", ghBin]);
    process.env.FINISH_GATE_GH = ghBin;
    // npm-Attrappe für das npm ci im Wegwerf-Worktree: merkt sich Aufruf und Stand, legt node_modules an
    npmBin = `${root}-npm`;
    writeFileSync(npmBin, `#!/usr/bin/env node
import { appendFileSync, existsSync, lstatSync, mkdirSync, readFileSync } from "node:fs";
const stand = !existsSync("node_modules") ? "fehlt" : lstatSync("node_modules").isSymbolicLink() ? "symlink" : "verzeichnis";
appendFileSync("${npmBin}.calls", JSON.stringify({ args: process.argv.slice(2), cwd: process.cwd(), git: readFileSync(".git", "utf8").trim(), node_modules: stand }) + "\\n");
mkdirSync("node_modules", { recursive: true });
`);
    execFileSync("chmod", ["+x", npmBin]);
    process.env.FINISH_GATE_NPM = npmBin;
  });
  afterEach(() => {
    delete process.env.FINISH_GATE_GH;
    delete process.env.FINISH_GATE_NPM;
    for (const d of [root, origin, `${root}-seed`, ghBin, `${ghBin}.calls`, npmBin, `${npmBin}.calls`]) rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  });

  it("Docs-PR von origin/main mit Beleg-Zeilen; das Checkout des Aufrufers bleibt wie es war", () => {
    const out = tick({ pr: 7, epic: "P9", tasks: ["T9.1", "T9.2"], cwd: root });
    expect(out).toMatchObject({ ok: true, tasks: ["T9.1", "T9.2"], evidence: { url: "https://github.test/o/r/pull/7", sha: SHA }, docsPr: "https://github.test/o/r/pull/8" });
    const onOrigin = git(root, "show", `origin/docs/beleg-p9-pr-7:epics/EPIC-P9-test.md`);
    expect(onOrigin).toContain(`- [x] **T9.1** Erste Beleg: https://github.test/o/r/pull/7 @${SHA}`);
    expect(onOrigin).toContain(`- [x] **T9.2** Zweite Beleg: https://github.test/o/r/pull/7 @${SHA}`);
    expect(git(root, "branch", "--show-current")).toBe("main");
    expect(readFileSync(join(root, "NOTIZ.txt"), "utf8")).toBe("lokal, nicht committet");
    // Nur noch das Haupt-Worktree des Klons — der Wegwerf-Worktree des Skripts ist weg.
    expect(git(root, "worktree", "list").split("\n")).toHaveLength(1);
    expect(calls().at(-1)).toBe("pr merge 8 --auto --merge --delete-branch");
    expect(git(root, "log", "-1", "--format=%s", "origin/docs/beleg-p9-pr-7")).toBe(". d epic-p9: Beleg für T9.1, T9.2 nach Merge von PR #7");
  });

  it("der Push aus dem Wegwerf-Worktree ist grün: npm ci dort, statt node_modules zu leihen", () => {
    const out = tick({ pr: 7, epic: "P9", tasks: ["T9.1"], cwd: root });
    expect(out).toMatchObject({ ok: true, tasks: ["T9.1"] });
    // npm ci lief im Wegwerf-Worktree — eigenes node_modules gab es dort noch nicht.
    const [call] = npmCalls();
    expect(call.args).toEqual(["ci", "--no-audit", "--no-fund"]);
    expect(call.cwd).not.toBe(root);
    expect(call.git).toMatch(/^gitdir: .*\/\.git\/worktrees\/finish-gate-/);
    expect(call.node_modules).toBe("fehlt");
    // Der Hook dort bestand nur mit einem echten node_modules — der Beleg liegt auf origin.
    expect(git(root, "show", "origin/docs/beleg-p9-pr-7:epics/EPIC-P9-test.md")).toContain(`- [x] **T9.1** Erste Beleg: https://github.test/o/r/pull/7 @${SHA}`);
    expect(calls().at(-1)).toBe("pr merge 8 --auto --merge --delete-branch");
  });

  it("ein roter pre-push-Hook zeigt seine Ursache: die letzten Ausgabezeilen, nicht die erste", () => {
    process.env.FAKE_HOOK_ROT = "1";
    let err;
    try {
      tick({ pr: 7, epic: "P9", tasks: ["T9.1"], cwd: root });
    } catch (e) {
      err = e;
    } finally {
      delete process.env.FAKE_HOOK_ROT;
    }
    expect(err?.message).toMatch(/^git push: /);
    expect(err.message).toContain("hook: Ursache TS2322 — HubDatabase doppelt");
    expect(err.message).toContain("failed to push some refs");
    // je Kanal die letzten 20 Zeilen: Zeile 11 bis 30 des Hooks, nicht mehr
    expect(err.message).toContain("hook-zeile-11\n");
    expect(err.message).not.toContain("hook-zeile-10\n");
  });

  it("ein roter Push hinterlässt keinen Ast: der Wiederholungsaufruf für dieselbe PR kommt durch (BUG-0364)", () => {
    process.env.FAKE_HOOK_ROT = "1";
    try {
      expect(() => tick({ pr: 7, epic: "P9", tasks: ["T9.1"], cwd: root })).toThrow(/failed to push some refs/);
    } finally {
      delete process.env.FAKE_HOOK_ROT;
    }
    expect(git(root, "branch", "--list", "docs/beleg-*")).toBe("");
    const out = tick({ pr: 7, epic: "P9", tasks: ["T9.1"], cwd: root });
    expect(out).toMatchObject({ ok: true, docsPr: "https://github.test/o/r/pull/8" });
    expect(git(root, "show", "origin/docs/beleg-p9-pr-7:epics/EPIC-P9-test.md")).toContain(`- [x] **T9.1** Erste Beleg: https://github.test/o/r/pull/7 @${SHA}`);
    expect(git(root, "worktree", "list").split("\n")).toHaveLength(1);
  });

  it("scheitert gh mehrzeilig, meldet tick die letzten Zeilen — nicht nur die erste", () => {
    process.env.FAKE_GH_ROT = "1";
    let err;
    try {
      tick({ pr: 7, epic: "P9", tasks: ["T9.1"], cwd: root });
    } catch (e) {
      err = e;
    } finally {
      delete process.env.FAKE_GH_ROT;
    }
    expect(err?.message).toBe("gh pr create: gh: Zeile 1\ngh: Ursache: Token darf den Ast nicht anlegen");
  });

  it("npm nicht gefunden: tick meldet den Spawn-Fehler statt einer leeren Ursache", () => {
    process.env.FINISH_GATE_NPM = join(root, "npm-fehlt");
    expect(() => tick({ pr: 7, epic: "P9", tasks: ["T9.1"], cwd: root })).toThrow(/^npm ci: spawnSync .* ENOENT$/);
    expect(git(root, "ls-remote", "--heads", "origin").includes("docs/beleg-")).toBe(false);
  });

  it("die Epic-Datei kommt aus dem Wegwerf-Worktree: steht der Aufrufer hinter main, bleiben gesetzte Belege", () => {
    // origin/main zieht davon — T9.2 hat inzwischen einen Beleg. Der Aufrufer bleibt auf dem alten Stand.
    const alt = "c".repeat(40);
    const seed = `${root}-seed`;
    writeFileSync(join(seed, "epics", "EPIC-P9-test.md"), `# EPIC-P9\n\n- [ ] **T9.1** Erste\n- [x] **T9.2** Zweite Beleg: https://github.test/o/r/pull/6 @${alt}\n`);
    git(seed, "commit", "-qam", ". d epics: Beleg für T9.2");
    git(seed, "push", "-q", "origin", "main");
    expect(readFileSync(join(root, "epics", "EPIC-P9-test.md"), "utf8")).not.toContain("Beleg:");
    expect(git(root, "ls-remote", "origin", "main")).not.toContain(git(root, "rev-parse", "HEAD"));

    const out = tick({ pr: 7, epic: "P9", tasks: ["T9.1"], cwd: root });
    expect(out).toMatchObject({ ok: true, tasks: ["T9.1"] });
    // Der erzeugte Text: origin/main unverändert plus genau der neue Beleg.
    const onMain = git(root, "show", "origin/main:epics/EPIC-P9-test.md");
    expect(onMain).toContain(`- [x] **T9.2** Zweite Beleg: https://github.test/o/r/pull/6 @${alt}`);
    expect(git(root, "show", "origin/docs/beleg-p9-pr-7:epics/EPIC-P9-test.md")).toBe(onMain.replace("- [ ] **T9.1** Erste", `- [x] **T9.1** Erste Beleg: https://github.test/o/r/pull/7 @${SHA}`));
    expect(git(root, "diff", "--numstat", "origin/main", "origin/docs/beleg-p9-pr-7")).toBe("1\t1\tepics/EPIC-P9-test.md");
    // Das Checkout des Aufrufers bleibt wie es war — hinter main, ohne Beleg.
    expect(readFileSync(join(root, "epics", "EPIC-P9-test.md"), "utf8")).not.toContain("Beleg:");
    expect(git(root, "branch", "--show-current")).toBe("main");
    expect(readFileSync(join(root, "NOTIZ.txt"), "utf8")).toBe("lokal, nicht committet");
  });

  it("ab vier Aufgaben steht die Anzahl im Titel — die Zusammenfassung bleibt unter 100 Zeichen", () => {
    const epicPath = join(root, "epics", "EPIC-P9-test.md");
    writeFileSync(epicPath, readFileSync(epicPath, "utf8") + "- [ ] **T9.3** Dritte\n- [ ] **T9.4** Vierte\n");
    git(root, "add", "-A");
    git(root, "commit", "-q", "-m", ". d epics: zwei Aufgaben mehr");
    git(root, "push", "-q", "origin", "main");
    const out = tick({ pr: 7, epic: "P9", tasks: ["T9.1", "T9.2", "T9.3", "T9.4"], cwd: root });
    expect(out.docsPr).toBe("https://github.test/o/r/pull/8");
    const subject = git(root, "log", "-1", "--format=%s", "origin/docs/beleg-p9-pr-7");
    expect(subject).toBe(". d epic-p9: Beleg für 4 Aufgaben nach Merge von PR #7");
    expect(subject.length).toBeLessThan(100);
    expect(git(root, "log", "-1", "--format=%b", "origin/docs/beleg-p9-pr-7")).toContain("Aufgaben: T9.1, T9.2, T9.3, T9.4");
  });

  it("vor dem Merge gibt es keinen Beleg; ohne Task-Kennung auch nicht — nichts wird gepusht", () => {
    process.env.FAKE_PR_STATE = "OPEN";
    try {
      expect(() => tick({ pr: 7, epic: "P9", tasks: ["T9.1"], cwd: root })).toThrow("PR #7 ist OPEN — Beleg erst nach Merge");
    } finally {
      delete process.env.FAKE_PR_STATE;
    }
    expect(() => tick({ pr: 7, epic: "P9", tasks: ["T9.404"], cwd: root })).toThrow("T9.404 nicht als Checkbox-Zeile");
    expect(git(root, "ls-remote", "--heads", "origin").includes("docs/beleg-")).toBe(false);
    // Und kein halbfertiger Rest im Repo des Aufrufers: kein Ast, kein Worktree.
    expect(git(root, "branch", "--list", "docs/beleg-*")).toBe("");
    expect(git(root, "worktree", "list").split("\n")).toHaveLength(1);
  });
});
