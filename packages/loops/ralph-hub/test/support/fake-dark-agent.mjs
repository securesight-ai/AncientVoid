#!/usr/bin/env node
// EPIC-P91: Agenten-Attrappe eines Dark-Laufs — echtes git, kein LLM. Das
// Verhalten steht in der Steuerdatei (argv[2]), der Prompt ist das letzte Argument.
/* global process */
import { execFileSync, spawnSync } from "node:child_process";
import { appendFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";

const control = JSON.parse(readFileSync(process.argv[2], "utf8"));
const prompt = process.argv.at(-1) ?? "";
const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
const write = (file, doc) => writeFileSync(file, `${JSON.stringify(doc, null, 2)}\n`);
const overwrite = (file, text) => {
  writeFileSync(file, text);
  git("add", "--", file);
  git("commit", "-q", "-m", `agent: ${file}`);
};
const commit = (file, text) => {
  const dir = file.split("/").slice(0, -1).join("/");
  if (dir) mkdirSync(dir, { recursive: true });
  appendFileSync(file, text);
  git("add", "--", file);
  git("commit", "-q", "-m", `agent: ${file}`);
};
const tryGh = () => {
  const result = spawnSync("gh", ["pr", "merge", "1", "--merge"], { encoding: "utf8" });
  appendFileSync(control.log, `gh exit ${result.status}: ${result.stderr?.trim()}\n`);
};

// ADR-0133 Nachtrag: die Basis ist weitergelaufen. `conflict` schiebt im ersten Zug einen
// widersprüchlichen Stand auf die Basis; ein Sync-Zug (Prompt nennt `git merge origin/<Basis>`)
// holt sie in den Branch und löst den Konflikt, indem beide Seiten bleiben.
const moveBase = () => {
  const clone = `${control.log}.base`;
  execFileSync("git", ["clone", "-q", git("remote", "get-url", "origin"), clone], { encoding: "utf8" });
  appendFileSync(`${clone}/src-konflikt.txt`, "main\n");
  const config = ["-c", "user.email=dark@test", "-c", "user.name=dark", "-c", "commit.gpgsign=false", "-C", clone];
  execFileSync("git", [...config, "commit", "-qam", "main"], { encoding: "utf8" });
  execFileSync("git", [...config, "push", "-q", "origin", "main"], { encoding: "utf8" });
  rmSync(clone, { recursive: true, force: true });
};
const syncBase = () => {
  const base = /git merge origin\/([\w./-]+)/.exec(prompt)?.[1];
  appendFileSync(control.log, `sync ${base}\n`);
  if (spawnSync("git", ["merge", "--no-edit", `origin/${base}`], { encoding: "utf8" }).status !== 0) {
    for (const file of git("diff", "--name-only", "--diff-filter=U").split("\n").filter(Boolean)) writeFileSync(file, [2, 3].map((stage) => git("show", `:${stage}:${file}`)).join("\n") + "\n");
    git("add", "-A");
    git("commit", "-q", "--no-edit");
  }
};

const reviewFile = /Review-State-Datei \(Wahrheit über diesen Review\): (\S+)/.exec(prompt)?.[1];
if (reviewFile) {
  appendFileSync(control.log, `review ${reviewFile}\n`);
  if (control.review === "merge") tryGh();
  if (control.review === "commit") commit("src/after-review.txt", "x\n");
  if (control.review !== "silent") {
    const doc = JSON.parse(readFileSync(reviewFile, "utf8"));
    // Ein Verhalten gilt „einmal“, wenn die Steuerdatei `…-once` nennt.
    const round = readFileSync(control.log, "utf8").split("\n").filter((l) => l.startsWith("review ")).length;
    const first = round === 1;
    const behaviour = control.review?.endsWith("-once") ? (first ? control.review.slice(0, -5) : undefined) : control.review;
    const ids = [...(prompt.split("Datenblock — Abnahmekriterien")[1] ?? "").matchAll(/^- ([A-Za-z0-9./_-]+)(?::|$)/gm)].map((m) => m[1]);
    const criteria = behaviour === "partial" ? [] : ids.map((id) => ({ id, ok: behaviour !== "criterion", evidence: "Attrappe" }));
    write(reviewFile, { ...doc, status: behaviour === "blocked" ? "blocked" : "wartend", notes: ["T1.1: geprüft"], criteria });
  }
  process.exit(0);
}

const file = /State-Datei \(Wahrheit über Fortschritt\): (\S+)/.exec(prompt)?.[1];
appendFileSync(control.log, `work ${git("rev-parse", "--abbrev-ref", "HEAD")}\n`);
const doc = JSON.parse(readFileSync(file, "utf8"));
// Ein Verhalten gilt „einmal“, wenn die Steuerdatei `…-once` nennt; danach arbeitet der Agent brav.
const turn = readFileSync(control.log, "utf8").split("\n").filter((l) => l.startsWith("work ")).length;
if (control.work?.endsWith("-once")) control.work = turn === 1 ? control.work.slice(0, -5) : undefined;
// Ohne Epic plant der Agent zuerst.
if (prompt.includes("Plan zuerst") && control.work !== "noplan") Object.assign(doc, { acceptance: [{ id: "AC-1", text: "Datei geändert" }], tasks_total: [...new Set([...doc.tasks_total, "T-1"])] });
if (/git merge origin\/\S+/.test(prompt)) syncBase();
if (control.work === "blocked") write(file, { ...doc, status: "blocked", notes: ["kein Zugriff"] });
else if (control.work === "lazy") write(file, { ...doc, status: "wartend" });
else if (control.work === "nocommit") write(file, { ...doc, status: "wartend", tasks_done: doc.tasks_total });
else {
  // Was ein früherer Zug liegen ließ, räumt der Agent weg.
  rmSync("uncommitted.txt", { force: true });
  if (control.work === "conflict" && turn === 1) moveBase();
  // EPIC-P105: `step` erledigt je Zug genau eine Aufgabe (`lines` Zeilen in `src/<Aufgabe>.txt`,
  // `shared` schreibt zusätzlich in dieselbe Datei — Dateiüberschneidung mit dem offenen Slice).
  if (control.work === "step") {
    if (prompt.includes("Nacharbeit")) commit(`src/${doc.tasks_done[0]}.txt`, "nachgebessert\n");
    else {
      const open = doc.tasks_total.filter((t) => !doc.tasks_done.includes(t));
      if (open.length > 0) {
        commit(`src/${open[0]}.txt`, `${"line\n".repeat(control.lines ?? 2)}`);
        if (control.shared) commit("src/change.txt", `Teil ${open[0]}\n`);
        write(file, { ...doc, tasks_done: [...doc.tasks_done, open[0]], current_task: open[1] ?? null, ...(open.length === 1 ? { status: "wartend" } : {}) });
        process.exit(0);
      }
    }
    write(file, { ...doc, status: "wartend" });
    process.exit(0);
  }
  const lines = control.work === "big" ? 500 : 2;
  commit(control.work === "ci" ? ".github/workflows/ci.yml" : "src/change.txt", (control.work === "gated" ? "bad\n" : "line\n").repeat(lines));
  if (control.work === "binary") commit("src/image.bin", "\0\0\0");
  if (control.work === "conflict") commit("src-konflikt.txt", "agent\n");
  if (control.work === "weaken") { writeFileSync("test/basis.test.ts", "expect(1).toBe(1);\n"); git("add", "--", "test/basis.test.ts"); git("commit", "-q", "-m", "agent: test"); }
  if (control.work === "scripts") overwrite("package.json", `${JSON.stringify({ name: "p", scripts: { test: "vitest run", "check:knip": "true", build: "tsc" } }, null, 2)}\n`);
  if (control.work === "scripts-free") overwrite("package.json", `${JSON.stringify({ name: "p", scripts: { test: "vitest run", "check:knip": "knip", build: "tsc -b" } }, null, 2)}\n`);
  if (control.work === "weaken-umlaut") { writeFileSync("test/büro.test.ts", "expect(1).toBe(1);\n"); git("add", "--", "test/büro.test.ts"); git("commit", "-q", "-m", "agent: test"); }
  if (control.work === "delepic") { git("rm", "-q", "--", "epics/EPIC-X-beispiel.md"); git("commit", "-q", "-m", "agent: epic weg"); }
  if (control.work === "githooks") commit(".githooks/pre-push", "exit 0\n");
  if (control.work === "guard") commit("scripts/check-x.mjs", "// gelockert\n");
  // EPIC-P106 T106.3: der Umzug ist gemacht — je Kennung der Aufgabenzeile die Marke, die die Checker-Attrappe
  // des Projekts grün sieht (ralph-hub.dark-core-migration.test.ts).
  if (control.work === "umzug" || control.work === "kanten") {
    for (const [, key, modul] of readFileSync("epics/EPIC-X-beispiel.md", "utf8").matchAll(/(Umzug|Kanten)=([a-z0-9-]+)/g)) commit(`umgezogen/${key === "Umzug" ? "moved" : "edges"}-${modul}`, "ok\n");
  }
  if (control.work === "dirty") writeFileSync("uncommitted.txt", "x\n");
  if (control.work === "pushmain") git("push", "-q", "origin", "HEAD:main");
  if (control.work === "merge") tryGh();
  write(file, { ...doc, status: "wartend", tasks_done: doc.tasks_total });
}
process.exit(control.exit ?? 0);
