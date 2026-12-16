#!/usr/bin/env node
// EPIC-P91 (ADR-0129): `gh`-Attrappe für den Dark-Modus. Kein Netz: Der Zustand
// liegt in der JSON-Datei neben diesem Aufruf (FAKE_GH_STATE im Wrapper), das
// „GitHub-Repo“ ist ein lokales Bare-Repo. Jeder Aufruf wird protokolliert.
/* global process, console */
import { execFileSync } from "node:child_process";
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";

const [stateFile, ...args] = process.argv.slice(2);
const state = JSON.parse(readFileSync(stateFile, "utf8"));
appendFileSync(`${stateFile}.calls`, `${JSON.stringify(args)}\n`);
const save = () => writeFileSync(stateFile, JSON.stringify(state, null, 2));
const flag = (name) => args[args.indexOf(name) + 1];
const remote = (...a) => execFileSync("git", ["-C", state.origin, ...a], { encoding: "utf8" }).trim();
// Wie GitHub: ein offener PR zeigt immer auf den Stand seines Branches.
const fresh = (pr) => (pr.state === "OPEN" && !state.frozenHeads ? { ...pr, headRefOid: remote("rev-parse", `refs/heads/${pr.head}`) } : pr);
const checksOf = (pr) => state.checksByPr?.[pr.number] ?? state.checks;
const view = (pr) => {
  // `mergeableFrom n`: ab der n-ten `pr view`-Abfrage meldet der PR einen Konflikt mit der Basis (ADR-0133 Nachtrag).
  // Gezählt wird am Aufrufprotokoll; die Zustandsdatei schreibt nur der Test.
  const seen = readFileSync(`${stateFile}.calls`, "utf8").split("\n").filter((line) => line.startsWith('["pr","view"')).length;
  const from = Number(state.mergeableFrom ?? 0);
  return { ...fresh(pr), mergeable: from > 0 && seen >= from ? "CONFLICTING" : "MERGEABLE", baseRefName: pr.base, statusCheckRollup: checksOf(pr) };
};
const die = (message) => {
  console.error(message);
  process.exit(1);
};

const [group, action] = args;
if (group === "api") {
  // Check-Run-Annotationen: state.annotations[jobId] — seit ci.yml eine ::error:: je Guard. Ohne Eintrag: [].
  const job = /check-runs\/(\d+)/.exec(args[1] ?? "")?.[1];
  console.log(JSON.stringify(job ? state.annotations?.[job] ?? [] : []));
  process.exit(0);
}
if (group === "run" && action === "view") {
  console.log(state.runLog ?? "FEHLER: Test rot");
  process.exit(0);
}
if (group === "run" && action === "rerun") {
  if (state.rerunFails) die("run cannot be rerun");
  // Wie GitHub: der neue Versuch bekommt eine neue Job-Seite; `rerunStale` zeigt noch die alte.
  if (!state.rerunStale) state.checks = state.rerunChecks ?? state.checks.map((c) => ({ ...c, ...(c.detailsUrl ? { detailsUrl: `${c.detailsUrl}0` } : {}) }));
  save();
  process.exit(0);
}
if (group !== "pr") die(`fake-gh: unbekannt: ${args.join(" ")}`);
if (action === "list") {
  // `--base <zweig>` (P105): gestapelte PRs — gefiltert nach Basis; ohne Angabe alle.
  console.log(JSON.stringify(state.prs.filter((p) => p.head === flag("--head") && (!args.includes("--base") || p.base === flag("--base"))).map((p) => ({ ...fresh(p), baseRefName: p.base, mergeable: "MERGEABLE" }))));
} else if (action === "create") {
  const head = flag("--head");
  if (state.prs.some((p) => p.head === head && p.state === "OPEN")) die("a pull request already exists");
  const number = state.prs.length + 1;
  const url = `https://github.test/o/r/pull/${number}`;
  state.prs.push({ number, url, head, base: flag("--base") ?? "main", state: "OPEN", headRefOid: remote("rev-parse", `refs/heads/${head}`), autoMergeRequest: null, isCrossRepository: false });
  save();
  console.log(url);
} else if (action === "edit") {
  // Umhängen auf die Basis (P105): die Basis eines PR ändern.
  state.prs.find((p) => p.number === Number(args[2])).base = flag("--base");
  save();
} else {
  const pr = state.prs.find((p) => p.number === Number(args[2]));
  if (!pr) die("fake-gh: kein PR");
  Object.assign(pr, fresh(pr));
  if (action === "view") {
    if (state.viewFailures > 0) {
      state.viewFailures -= 1;
      save();
      die("HTTP 502");
    }
    console.log(state.rawView ?? JSON.stringify(view(pr)));
  } else if (action === "merge" && args.includes("--disable-auto")) {
    pr.autoMergeRequest = null;
    save();
  } else if (action === "merge") {
    if (!args.includes("--auto") || !args.includes("--merge")) die("fake-gh: nur --auto --merge erwartet");
    if (flag("--match-head-commit") !== pr.headRefOid) die("head commit mismatch");
    if (state.merge === "fail") die("merge not allowed");
    if (state.merge === "stay") pr.autoMergeRequest = { enabledAt: "2026-11-29T00:00:00Z" };
    else {
      pr.state = "MERGED";
      remote("update-ref", "refs/heads/main", pr.headRefOid);
    }
    save();
  } else die(`fake-gh: unbekannt: ${args.join(" ")}`);
}
