import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { LoopDarkLimits, LoopDarkPrevious } from "@ancientvoid/contracts";
import { baseGateProblem, clip, firstLine } from "./gates.ts";
import { composeCriteria } from "./plan.ts";
import { type CommandResult } from "./shell.ts";
import { Blocked, COMMAND_TIMEOUT_MS, mergeMarker } from "./dark-support.ts";
import type { DarkRunApi } from "./dark-api.ts";
import type { Slice } from "./dark-types.ts";

/**
 * ADR-0141: Vor dem ersten Zug zieht der Lauf — `fetch`, dann seinen eigenen Worktree von der
 * Basis oder den Branch eines früheren Laufs. Der Checkout des Menschen bleibt, wie er ist:
 * unsauber, auf einem anderen Zweig, mitten in Arbeit. Der Lauf hängt an keinem davon.
 */
export async function prepare(this: DarkRunApi): Promise<boolean> {
  if (this.h.cursor.phase !== "prepare") return !this.done;
  return this.guarded(async () => {
    const limits = await this.allow("verify");
    await this.ignoreStateDir();
    await this.network("verify", ["git", "fetch", "--no-tags", "origin", limits.baseBranch]);
    const listed = await this.out("verify", ["git", "ls-tree", "-r", "--name-only", `refs/remotes/origin/${limits.baseBranch}`, "--", "epics", "bugs"]);
    const previous = this.h.cursor.previous;
    const resume = previous && !previous.merged && !this.h.fresh ? previous : null;
    // ADR-0142: auch eine Aufgabe aus einem Epic der Basis ist ein Auftrag — sie steht nicht in der Pfadliste.
    if (!resume?.criteria?.length && !this.h.hasAssignment(listed.split("\n")) && !(await this.taskOnBase(`refs/remotes/origin/${limits.baseBranch}`, this.h.target)))
      throw new Blocked("verify", `Kein Auftrag: weder Anforderungstext noch Epic-, Bug- oder ADR-Datei noch Aufgabe zu ${this.h.target}`);
    if (resume && (await this.branchState(resume.branch)).exists) await this.continueBranch(resume);
    else await this.freshBranch(limits);
  });
}


/**
 * Der Worktree des Branches: über Neustarts (K7) und über „Weiter“ in einer neuen Session derselbe —
 * der Branch liegt genau einmal ausgecheckt. `ralph/<Ziel>` wird zu `ralph_<Ziel>` (Ziele haben keinen Schrägstrich).
 */
export function worktreeOf(this: DarkRunApi, branch: string): string {
  return join(this.h.worktreesDir, branch.replaceAll("/", "_"));
}


/** Steht die Aufgabe (`T96.1`) als Zeile in einem Epic der Basis? Feste Zeichenkette, kein Muster. */
export async function taskOnBase(this: DarkRunApi, ref: string, task: string): Promise<boolean> {
  if (!/^T\d+\.\d+$/.test(task)) return false;
  return (await this.run(["git", "grep", "-q", "-F", `**${task}**`, ref, "--", "epics"])).code === 0;
}


/** Der Zweig, auf den ein Verzeichnis ausgecheckt ist. */
export async function branchAt(this: DarkRunApi, dir: string): Promise<string> {
  return this.out("verify", ["git", "rev-parse", "--abbrev-ref", "HEAD"], dir);
}


/** Der Stand eines lokalen Branches; leer, wenn es ihn nicht gibt. */
export async function headOf(this: DarkRunApi, branch: string): Promise<string> {
  const result = await this.run(["git", "rev-parse", "--verify", "--quiet", `refs/heads/${branch}`]);
  return result.code === 0 ? result.stdout.trim() : "";
}


/**
 * Die Verwaltung der Worktrees läuft immer aus dem Projekt-Checkout: `add` legt das Verzeichnis erst an,
 * `remove` löscht es — hineinwechseln darf die Hülle dort nie.
 */
export function worktreeCommand(this: DarkRunApi, argv: string[]): Promise<CommandResult> {
  return this.must("verify", argv, 1, this.h.ctx.workdir);
}


/** Worktree und seinen Branch entfernen — nur was dieser Lauf selbst angelegt hat. */
export async function clearWorktree(this: DarkRunApi, workDir: string, branch: string): Promise<void> {
  const project = this.h.ctx.workdir;
  await this.run(["git", "worktree", "remove", "--force", workDir], COMMAND_TIMEOUT_MS, project);
  await this.run(["git", "worktree", "prune"], COMMAND_TIMEOUT_MS, project);
  await this.run(["git", "branch", "-D", branch], COMMAND_TIMEOUT_MS, project);
}


export async function branchState(this: DarkRunApi, branch: string): Promise<{ local: boolean; remote: string | null; exists: boolean }> {
  const local = (await this.run(["git", "rev-parse", "--verify", "--quiet", `refs/heads/${branch}`])).code === 0;
  const listed = (await this.network("verify", ["git", "ls-remote", "--heads", "origin", `refs/heads/${branch}`])).stdout.trim();
  const remote = listed ? listed.split(/\s/)[0]! : null;
  return { local, remote, exists: local || remote !== null };
}


export async function freshBranch(this: DarkRunApi, limits: LoopDarkLimits): Promise<void> {
  const baseSha = await this.out("verify", ["git", "rev-parse", `refs/remotes/origin/${limits.baseBranch}`]);
  let branch = `ralph/${this.h.target}`;
  const state = await this.branchState(branch);
  // Ein beim Anlegen unterbrochener Lauf (K7): sein Worktree und sein noch leerer Branch gehören ihm.
  let mine = this.h.cursor.workDir === this.worktreeOf(branch) && state.local && state.remote === null && (await this.headOf(branch)) === baseSha;
  if (mine && !existsSync(join(this.h.cursor.workDir!))) {
    await this.clearWorktree(this.h.cursor.workDir!, branch);
    mine = false;
  }
  if (state.exists && !mine) {
    if (!this.h.fresh && !this.h.cursor.previous) throw new Blocked("verify", `Branch ${branch} existiert bereits und stammt aus keinem Dark-Lauf dieses Hubs — mit „neu beginnen“ starten oder prüfen und löschen`);
    let free: string | null = null;
    for (let n = 2; n <= 20 && !free; n++) if (!(await this.branchState(`${branch}-${n}`)).exists) free = `${branch}-${n}`;
    if (!free) throw new Blocked("verify", `Kein freier Branch-Name für ${this.h.target} — alte Branches aufräumen`);
    branch = free;
  }
  this.requireReady(baseSha);
  this.h.cursor.branch = branch;
  const workDir = this.worktreeOf(branch);
  if (!mine) {
    this.h.cursor.workDir = workDir;
    this.h.save();
    await this.worktreeCommand(["git", "worktree", "add", "-b", branch, workDir, baseSha]);
  }
  this.h.cursor.baseSha = baseSha;
  this.blockOn(await baseGateProblem(this.gateEnv(), baseSha));
  this.h.branchReady(false);
  this.ready(baseSha, `Branch ${branch} von origin/${limits.baseBranch} im eigenen Worktree`);
}


/** ADR-0133: Branch, Basis und Kriterien kommen vom Hub, nicht aus dem Projekt. */
export async function continueBranch(this: DarkRunApi, previous: LoopDarkPrevious): Promise<void> {
  const { branch, baseSha } = previous;
  const state = await this.branchState(branch);
  if (state.remote) await this.network("verify", ["git", "fetch", "--no-tags", "origin", branch]);
  const current = await this.out("verify", ["git", "rev-parse", "--abbrev-ref", "HEAD"]);
  // Ein Lauf von vor ADR-0141 arbeitete im Projekt-Checkout; steht der noch auf seinem Branch, bleibt es dabei.
  const inPlace = !this.h.cursor.workDir && current === branch;
  if (inPlace) {
    if (current !== "HEAD") this.h.cursor.originalBranch = current;
  } else {
    const workDir = this.worktreeOf(branch);
    // K7: fehlt der Worktree des Laufs (unterbrochen angelegt), wird er neu angelegt.
    if (!existsSync(join(workDir, ".git"))) await this.run(["git", "worktree", "prune"], COMMAND_TIMEOUT_MS, this.h.ctx.workdir);
    if (!existsSync(join(workDir, ".git")) || (await this.branchAt(workDir)) !== branch) {
      this.h.cursor.workDir = workDir;
      this.h.save();
      await this.worktreeCommand(state.local ? ["git", "worktree", "add", workDir, branch] : ["git", "worktree", "add", "-b", branch, workDir, state.remote!]);
    }
    // Ab hier arbeitet der Lauf dort — nach „Weiter“ und nach einem Neustart (K7) denselbe Worktree.
    this.h.cursor.workDir = workDir;
  }
  this.h.save();
  if (state.local && state.remote && (await this.run(["git", "merge-base", "--is-ancestor", state.remote, "HEAD"])).code !== 0) await this.must("verify", ["git", "merge", "--ff-only", state.remote]);
  if ((await this.run(["git", "merge-base", "--is-ancestor", baseSha, "HEAD"])).code !== 0) throw new Blocked("verify", `Branch ${branch} steht nicht mehr auf seiner Basis (umgeschrieben)`);
  this.h.cursor.branch = branch;
  this.h.cursor.pushed = state.remote ? [state.remote] : [];
  this.requireReady(baseSha);
  this.h.cursor.baseSha = baseSha;
  this.h.branchReady(true);
  // Die früher festgehaltenen Kriterien gelten weiter, auch wenn der Branch sein Epic geändert hat.
  const kept = composeCriteria(previous.criteria ?? [], this.h.cursor.requirement ?? null);
  if (kept.length > 0) this.h.cursor.criteria = kept;
  const feedback = previous.gate && previous.reason ? { gate: previous.gate, reason: previous.reason } : undefined;
  if (feedback) this.h.cursor.feedback = feedback;
  this.h.reopen(feedback);
  this.ready(baseSha, `Branch ${branch} eines früheren Laufs weitergeführt`);
}


/**
 * Commits dieses Laufs — die erste Elternlinie ohne Merge-Commits — liegen schon
 * auf der Basis → jemand hat am Connector vorbei gemergt. Die selbst geholte Basis
 * (Merge-Commit, ADR-0133 Nachtrag) ist kein Verstoß.
 */
export async function notOnBase(this: DarkRunApi, limits: LoopDarkLimits, base: string, head: string): Promise<void> {
  const own = ["--first-parent", "--no-merges"];
  const expected = Number(await this.out("verify", ["git", "rev-list", "--count", ...own, `${base}..${head}`]));
  const missing = Number(await this.out("verify", ["git", "rev-list", "--count", ...own, head, `^origin/${limits.baseBranch}`, `^${base}`]));
  if (missing < expected) throw new Blocked("merge", `Merge außerhalb des Connectors: Commits des Laufs liegen schon auf ${limits.baseBranch}`);
}


/**
 * ADR-0133 Nachtrag: Ist die Basis so weitergelaufen, dass der Branch nicht mehr
 * konfliktfrei hineinpasst, ist das Arbeit — der Agent holt sie in den Branch.
 * Der Merge-Probelauf rührt weder Branch noch Arbeitsbaum an. Meldet das git des
 * Hosts die Option nicht, entfällt die Vorprüfung; der PR sagt den Konflikt später.
 */
export async function noBaseConflict(this: DarkRunApi, limits: LoopDarkLimits, head: string): Promise<void> {
  const probe = await this.run(["git", "merge-tree", "--write-tree", "--name-only", `refs/remotes/origin/${limits.baseBranch}`, head]);
  if (probe.code === 0) return;
  if (probe.code !== 1) {
    this.h.ctx.log("warn", "dark: merge-tree nicht auswertbar", { code: probe.code, stderr: firstLine(probe.stderr) });
    return;
  }
  // Bis zur ersten Leerzeile stehen die Konfliktdateien; danach nur Meldungen zum Probelauf.
  const files = (probe.stdout.split("\n\n")[0] ?? "").split("\n").slice(1).filter(Boolean);
  throw new Blocked("verify", `Branch ${this.branch} steht im Konflikt mit origin/${limits.baseBranch}: ${clip(files.join(", "), 160) || "Dateien nicht genannt"}`, "work", undefined, limits.baseBranch);
}


export async function unchanged(this: DarkRunApi, slice: Slice): Promise<void> {
  this.checkMarker();
  const head = await this.out("review", ["git", "rev-parse", "HEAD"]);
  const branch = await this.out("review", ["git", "rev-parse", "--abbrev-ref", "HEAD"]);
  const dirty = await this.out("review", ["git", "status", "--porcelain"]);
  if (head !== slice.head || branch !== this.branch || dirty !== "") throw new Blocked("review", "Stand nach der Prüfung geändert — geprüft ist nicht, was gemergt würde", "work", undefined, undefined, slice.id);
  const limits = await this.allow("review");
  await this.network("review", ["git", "fetch", "--no-tags", "origin", limits.baseBranch]);
  await this.notOnBase(limits, slice.from, head);
}


export function checkMarker(this: DarkRunApi): void {
  const marker = mergeMarker(this.h.runDir);
  if (!existsSync(marker)) return;
  const call = firstLine(readFileSync(marker, "utf8"));
  this.h.note("loop.broken", `ralph-hub dark: Agent hat einen Merge versucht (${call})`, { reason: "Merge-Versuch durch den Agenten" });
  throw new Blocked("merge", `Agent hat selbst gemergt bzw. es versucht: ${call}`);
}

// ── Ende ─────────────────────────────────────────────────────────────────
