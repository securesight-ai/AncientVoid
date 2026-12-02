import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { evaluatePr, tickLines, tick } from "./finish-gate.mjs";
import { classifyEpicText } from "./epic-status.mjs";

// Abschluss-Wächter: „fertig" ist ein Exit-Code. Die Urteilsfunktion ist rein; `tick` fährt
// gegen eine gh-Attrappe und ein lokales Bare-Repo (kein Netz).

const SHA = "0123456789abcdef0123456789abcdef01234567";
const pr = (checks, extra = {}) => ({ number: 7, url: "https://github.test/o/r/pull/7", headRefOid: SHA, state: "OPEN", baseRefName: "main", mergeable: "MERGEABLE", mergeStateStatus: "CLEAN", statusCheckRollup: checks, ...extra });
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

  it("verify fehlt im Rollup: fertig gibt es nicht; --allow-failed ist ein benannter Ausnahmeantrag", () => {
    expect(evaluatePr(pr([ok("e2e-pr")])).missing).toEqual([{ check: "verify", detail: "verify fehlt im Check-Rollup" }]);
    expect(evaluatePr(pr([ok("verify"), { name: "e2e-pr", conclusion: "FAILURE" }]), { allowFailed: ["e2e-pr"] }).ok).toBe(true);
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
  const calls = () => (readFileSync(`${ghBin}.calls`, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l).join(" ")));
  const git = (cwd, ...a) => execFileSync("git", a, { cwd, encoding: "utf8" }).trim();

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "finish-gate-"));
    origin = `${root}-origin.git`;
    git(root, "init", "-q", "--bare", "-b", "main", origin);
    const work = `${root}-seed`;
    mkdirSync(join(work, "epics"), { recursive: true });
    writeFileSync(join(work, "epics", "EPIC-P9-test.md"), "# EPIC-P9\n\n**Abschluss-Wächter:** finish-gate\n\n- [ ] **T9.1** Erste\n- [ ] **T9.2** Zweite\n");
    git(work, "init", "-q", "-b", "main");
    git(work, "config", "user.email", "t@t");
    git(work, "config", "user.name", "t");
    git(work, "add", "-A");
    git(work, "commit", "-q", "-m", ". d epics: seed");
    git(work, "remote", "add", "origin", origin);
    git(work, "push", "-q", "origin", "main");
    // Checkout des Aufrufers (schmutzig — muss unberührt bleiben)
    git(root, "clone", "-q", origin, root);
    git(root, "config", "user.email", "t@t");
    git(root, "config", "user.name", "t");
    writeFileSync(join(root, "NOTIZ.txt"), "lokal, nicht committet");
    // gh-Attrappe
    ghBin = `${root}-gh`;
    writeFileSync(ghBin, `#!/usr/bin/env node
import { appendFileSync } from "node:fs";
const args = process.argv.slice(2);
appendFileSync("${ghBin}.calls", JSON.stringify(args) + "\\n");
if (args[0] === "pr" && args[1] === "view") console.log(JSON.stringify({ number: 7, url: "https://github.test/o/r/pull/7", title: "! F ralph: Dark-Lauf", state: process.env.FAKE_PR_STATE ?? "MERGED", mergeCommit: { oid: "${SHA}" }, baseRefName: "main", headRefOid: "b".repeat(40), mergeable: "MERGEABLE", statusCheckRollup: [] }));
else if (args[0] === "pr" && args[1] === "create") console.log("https://github.test/o/r/pull/8");
else if (args[0] === "pr" && args[1] === "merge") console.log("");
else { console.error("fake: " + args.join(" ")); process.exit(1); }
`);
    execFileSync("chmod", ["+x", ghBin]);
    process.env.FINISH_GATE_GH = ghBin;
  });
  afterEach(() => {
    delete process.env.FINISH_GATE_GH;
    for (const d of [root, origin, `${root}-seed`, `${ghBin}`, `${ghBin}.calls`]) rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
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

  it("vor dem Merge gibt es keinen Beleg; ohne Task-Kennung auch nicht — nichts wird gepusht", () => {
    process.env.FAKE_PR_STATE = "OPEN";
    try {
      expect(() => tick({ pr: 7, epic: "P9", tasks: ["T9.1"], cwd: root })).toThrow("PR #7 ist OPEN — Beleg erst nach Merge");
    } finally {
      delete process.env.FAKE_PR_STATE;
    }
    expect(() => tick({ pr: 7, epic: "P9", tasks: ["T9.404"], cwd: root })).toThrow("T9.404 nicht als Checkbox-Zeile");
    expect(git(root, "ls-remote", "--heads", "origin").includes("docs/beleg-")).toBe(false);
  });
});
