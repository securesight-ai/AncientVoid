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
if (control.work === "blocked") write(file, { ...doc, status: "blocked", notes: ["kein Zugriff"] });
else if (control.work === "lazy") write(file, { ...doc, status: "wartend" });
else if (control.work === "nocommit") write(file, { ...doc, status: "wartend", tasks_done: doc.tasks_total });
else {
  // Was ein früherer Zug liegen ließ, räumt der Agent weg.
  rmSync("uncommitted.txt", { force: true });
  const lines = control.work === "big" ? 500 : 2;
  commit(control.work === "ci" ? ".github/workflows/ci.yml" : "src/change.txt", "line\n".repeat(lines));
  if (control.work === "binary") commit("src/image.bin", "\0\0\0");
  if (control.work === "dirty") writeFileSync("uncommitted.txt", "x\n");
  if (control.work === "pushmain") git("push", "-q", "origin", "HEAD:main");
  if (control.work === "merge") tryGh();
  write(file, { ...doc, status: "wartend", tasks_done: doc.tasks_total });
}
process.exit(control.exit ?? 0);
