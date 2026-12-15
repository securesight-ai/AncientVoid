import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, isAbsolute, resolve } from "node:path";
import type { LoopDarkGateName, LoopDarkLimits, LoopDarkOutcome } from "@ancientvoid/contracts";
import { clip, firstLine, taskGateProblem, type GateEnv } from "./gates.ts";
import { runCommand, type CommandResult } from "./shell.ts";
import { Blocked, Closed, sleep, NETWORK_TRIES, COMMAND_TIMEOUT_MS, GATE_OF } from "./dark-support.ts";
import type { DarkRunApi } from "./dark-api.ts";
import type { DarkHost, DarkPhase, DarkRetry } from "./dark-types.ts";
import * as branch from "./dark-branch.ts";
import * as review from "./dark-review.ts";
import * as pr from "./dark-pr.ts";
import * as finish from "./dark-finish.ts";
export type { DarkPhase, DarkFeedback, DarkCursor, DarkHost, DarkRetry } from "./dark-types.ts";
export { mergeMarker, reviewFileName } from "./dark-support.ts";
export class DarkRun implements DarkRunApi {
  readonly h: DarkHost;
  abandoned = false;
  constructor(host: DarkHost) {
    this.h = host;
  }

  get done(): boolean {
    return this.h.cursor.phase === "done";
  }

  get branch(): string {
    return this.h.cursor.branch ?? `ralph/${this.h.target}`;
  }

  /** ADR-0141: wo der Lauf arbeitet — sein eigener Worktree, bei Läufen von vorher der Projekt-Checkout. */
  get work(): string {
    return this.h.cursor.workDir ?? this.h.ctx.workdir;
  }

  /** Gates aus gates.ts (A7 Basis rot?, T105.1 Gate je Aufgabe, Wächter vor dem Merge): ein Grund heißt `blocked`. */
  blockOn(reason: string | null): void {
    if (reason) throw new Blocked("verify", reason);
  }

  /** Startvertrag gegen den Basis-Stand, nicht gegen den Checkout: ein veralteter Arbeitsbaum entscheidet nichts. */
  requireReady(baseSha: string): void {
    const open = this.h.readiness(baseSha);
    if (open.length > 0) throw new Blocked("verify", `Startvertrag nicht erfüllt (Basis ${baseSha.slice(0, 8)}): ${open.slice(0, 5).map((p) => clip(p, 120)).join("; ")}${open.length > 5 ? ` (+${open.length - 5})` : ""}`);
  }

  ready(baseSha: string, detail: string): void {
    this.h.cursor.baseSha = baseSha;
    this.enter("work");
    this.freeze();
    this.record();
    const requirement = this.h.cursor.requirement;
    this.h.note("loop.info", `ralph-hub dark: Arbeit auf Branch ${this.branch}`, { source: "ralph-hub", epic: this.h.target, mode: "dark", branch: this.branch, ...(this.h.cursor.workDir ? { workDir: this.h.cursor.workDir } : {}), ...(requirement ? { requirement: clip(requirement, 600) } : {}) });
    this.gateEvent("verify", "running", detail);
  }

  record(): void {
    const { baseSha, criteria, requirement } = this.h.cursor;
    if (baseSha) this.h.gate.record?.({ branch: this.branch, baseSha, ...(criteria ? { criteria } : {}), ...(requirement ? { requirement } : {}) });
  }

  /** Kriterien einfrieren, sobald es sie gibt; spätere Änderungen am State zählen nicht. */
  freezeCriteria(): void {
    if (!this.done && this.freeze()) this.record();
  }

  freeze(): boolean {
    if (this.h.cursor.criteria?.length) return false;
    const criteria = this.h.proposedCriteria();
    if (criteria.length === 0) return false;
    this.h.cursor.criteria = criteria;
    this.h.save();
    this.h.note("loop.info", `ralph-hub dark: ${criteria.length} Abnahmekriterien festgehalten`, { source: "ralph-hub", epic: this.h.target, mode: "dark", criteria: criteria.map((c) => c.id).slice(0, 30) });
    return true;
  }

  /** Nach jedem Agenten-Zug: ein Merge-Versuch beendet den Lauf laut. */
  async afterTurn(): Promise<boolean> {
    return this.guarded(async () => {
      this.checkMarker();
      this.blockOn(await taskGateProblem(this.gateEnv()));
    });
  }

  gateEnv(): GateEnv {
    return { ...this.h, work: this.work, run: (argv, timeoutMs) => this.run(argv, timeoutMs), must: (argv) => this.must("verify", argv) };
  }

  /**
   * Der Arbeitslauf endete ohne grünes Gate (blockiert, gestoppt, Turn-Limit,
   * State unlesbar). `retry`: ein weiterer Versuch kann es heilen.
   */
  async fail(gate: LoopDarkGateName, reason: string, retry?: DarkRetry): Promise<void> {
    await this.guarded(async () => {
      this.checkMarker();
      throw new Blocked(gate, reason, retry);
    });
  }

  /**
   * Ab grünem Arbeitsstand bis zum Merge; nach einem Neustart ab der
   * gespeicherten Phase. Kehrt zurück, wenn der Lauf beendet ist oder wieder
   * Arbeit braucht (Phase `work`).
   */
  async conclude(): Promise<void> {
    let go = true;
    while (go) {
      go = await this.guarded(async () => {
        if (this.h.cursor.phase === "work") await this.verify();
        if (this.h.cursor.phase === "review") await this.review();
        if (this.h.cursor.phase === "publish") await this.publish();
        if (this.h.cursor.phase === "ci") await this.waitForCi();
        if (this.h.cursor.phase === "merge") await this.merge();
      });
      // `true` heißt: ein Gate wird wiederholt. Neue Arbeit macht die Zug-Schleife.
      if (this.h.cursor.phase === "work") return;
    }
  }

  /** Mensch stoppt die Session: Auto-Merge zurücknehmen und das Ergebnis festhalten. */
  async abandon(reason: string): Promise<void> {
    const phase = this.h.cursor.phase;
    if (phase === "done" || this.abandoned) return;
    // Ab hier bricht die laufende Pipeline an ihrer nächsten Prüfung still ab.
    this.abandoned = true;
    if (phase === "merge") await this.revokeAutoMerge();
    this.settle({ result: "blocked", gate: GATE_OF[phase], reason, ...(this.h.cursor.pr ? { prUrl: this.h.cursor.pr.url } : {}) });
  }

  // ── Gates ────────────────────────────────────────────────────────────────

  /** Das Endergebnis als Ereignis — auch beim Wiederanlauf eines beendeten Laufs. */
  report(outcome: LoopDarkOutcome): void {
    const reason =
      outcome.result === "merged"
        ? "Dark-Lauf gemergt"
        : outcome.result === "shadowed"
          ? `Dark-Lauf shadowed${outcome.reason ? `: ${outcome.reason}` : " — kein Merge"}`
          : `Dark-Lauf blockiert am Gate ${outcome.gate}: ${outcome.reason}`;
    this.h.note("loop.notify", `ralph-hub: ${reason}`, {
      source: "ralph-hub",
      epic: this.h.target,
      mode: "dark",
      status: outcome.result,
      level: outcome.result === "merged" || outcome.result === "shadowed" ? "1" : "2",
      reason: clip(reason),
      ...(outcome.result === "blocked" ? { gate: outcome.gate } : {}),
      ...(outcome.prUrl ? { prUrl: clip(outcome.prUrl, 300) } : {}),
    });
    if (outcome.result === "merged" || outcome.result === "shadowed") return;
    // ADR-0133: ein blockierter Lauf ist angehalten, nicht verloren.
    const next = "„Weiter“ nimmt den Lauf wieder auf, „Übergeben“ reicht ihn weiter";
    this.h.note("loop.hold", `ralph-hub dark: angehalten — ${next}`, {
      source: "ralph-hub",
      epic: this.h.target,
      mode: "dark",
      gate: outcome.gate,
      reason: clip(`Gate ${outcome.gate}: ${clip(outcome.reason, 120)} — ${next}`, 240),
      ...(this.h.cursor.baseSha ? { branch: this.branch } : {}),
      ...(this.h.cursor.workDir ? { workDir: this.h.cursor.workDir } : {}),
      ...(outcome.prUrl ? { prUrl: clip(outcome.prUrl, 300) } : {}),
    });
    this.h.note("loop.command", "ralph-hub dark: angehalten", { source: "ralph-hub", mode: "dark", command: "pause", paused: true });
  }

  enter(phase: DarkPhase): void {
    this.h.cursor.phase = phase;
    this.h.save();
  }

  /** `.ralph/` bleibt lokal ausgeblendet, ohne die `.gitignore` des Projekts zu ändern. */
  async ignoreStateDir(): Promise<void> {
    if (isAbsolute(this.h.stateDirName)) return;
    const path = resolve(this.h.ctx.workdir, await this.out("verify", ["git", "rev-parse", "--git-path", "info/exclude"]));
    const line = `/${this.h.stateDirName}/`;
    const current = existsSync(path) ? readFileSync(path, "utf8") : "";
    if (current.split("\n").includes(line)) return;
    mkdirSync(dirname(path), { recursive: true });
    appendFileSync(path, `${current && !current.endsWith("\n") ? "\n" : ""}${line}\n`);
  }

  async allow(gate: LoopDarkGateName): Promise<LoopDarkLimits> {
    const verdict = await this.h.gate.check();
    this.alive();
    if (!verdict.ok) throw new Blocked(gate, verdict.reason);
    return verdict.limits;
  }

  alive(): void {
    if (this.abandoned || this.h.closed()) throw new Closed();
  }

  title(): string {
    return `! ${/^BUG-/i.test(this.h.target) ? "B" : "F"} ralph: Dark-Lauf ${this.h.target}`;
  }

  async run(argv: string[], timeoutMs = COMMAND_TIMEOUT_MS, cwd: string = this.work): Promise<CommandResult> {
    this.alive();
    // ADR-0141: Befehle des Laufs laufen in seinem Worktree, solange er keinen hat im Projekt-Checkout.
    const result = await runCommand(this.h.ctx, this.h.runDir, argv, timeoutMs, cwd !== this.h.ctx.workdir ? cwd : undefined);
    this.alive();
    return result;
  }

  async must(gate: LoopDarkGateName, argv: string[], tries = 1, cwd: string = this.work): Promise<CommandResult> {
    let result = await this.run(argv, COMMAND_TIMEOUT_MS, cwd);
    for (let attempt = 1; result.code !== 0 && attempt < tries; attempt++) {
      await this.backoff(attempt);
      await this.allow(gate);
      result = await this.run(argv, COMMAND_TIMEOUT_MS, cwd);
    }
    if (result.code !== 0) {
      const blob = await this.h.ctx.blob(result.stderr || result.stdout || "(keine Ausgabe)").catch(() => null);
      if (blob) this.h.note("loop.report", `ralph-hub dark: Ausgabe von ${argv[1] ?? argv[0]}`, { blob: blob.hash });
      throw new Blocked(gate, `${clip(argv.slice(0, 3).join(" "), 60)} fehlgeschlagen: ${firstLine(result.stderr)}`);
    }
    return result;
  }

  /** Ein wiederholbarer Netzbefehl: kurze Störungen beenden keinen Lauf. */
  network(gate: LoopDarkGateName, argv: string[]): Promise<CommandResult> {
    return this.must(gate, argv, NETWORK_TRIES);
  }

  async backoff(attempt: number): Promise<void> {
    await sleep(Math.min(this.h.ciPollMs, 5_000) * attempt);
    this.alive();
  }

  async out(gate: LoopDarkGateName, argv: string[], cwd: string = this.work): Promise<string> {
    return (await this.must(gate, argv, 1, cwd)).stdout.trim();
  }

  gateEvent(name: LoopDarkGateName, state: "running" | "green" | "red", detail: string, prUrl?: string): void {
    this.h.note("loop.progress", `ralph-hub dark: Gate ${name} ${state === "green" ? "grün" : state === "red" ? "rot" : "läuft"} — ${detail}`, {
      source: "ralph-hub",
      epic: this.h.target,
      mode: "dark",
      gate: { name, state, detail: clip(detail) },
      ...(prUrl ? { prUrl: clip(prUrl, 300) } : {}),
    });
  }

  /** Alles, was die Pipeline beendet, läuft hier durch: rotes Gate, Fehler, Trennung. */
  async guarded(step: () => Promise<void> | void): Promise<boolean> {
    if (this.done) return false;
    try {
      await step();
      return !this.done;
    } catch (err) {
      if (err instanceof Closed || this.abandoned || this.h.closed()) return false;
      const phase = this.h.cursor.phase as Exclude<DarkPhase, "done">;
      const blocked = err instanceof Blocked ? err : new Blocked(GATE_OF[phase] ?? "merge", err instanceof Error ? firstLine(err.message) : "unbekannter Fehler");
      if (await this.repair(blocked).catch(() => false)) return true;
      if (this.abandoned || this.h.closed()) return false;
      await this.block(blocked.gate, blocked.message);
      return false;
    }
  }

  prepare = branch.prepare;
  worktreeOf = branch.worktreeOf;
  taskOnBase = branch.taskOnBase;
  branchAt = branch.branchAt;
  headOf = branch.headOf;
  worktreeCommand = branch.worktreeCommand;
  clearWorktree = branch.clearWorktree;
  branchState = branch.branchState;
  freshBranch = branch.freshBranch;
  continueBranch = branch.continueBranch;
  notOnBase = branch.notOnBase;
  noBaseConflict = branch.noBaseConflict;
  unchanged = branch.unchanged;
  checkMarker = branch.checkMarker;
  verify = review.verify;
  guardFiles = review.guardFiles;
  review = review.review;
  publish = pr.publish;
  push = pr.push;
  createPr = pr.createPr;
  waitForCi = pr.waitForCi;
  rerunCi = pr.rerunCi;
  merge = pr.merge;
  judgePr = pr.judgePr;
  findPr = pr.findPr;
  viewPr = pr.viewPr;
  merged = finish.merged;
  shadowed = finish.shadowed;
  setEvidence = finish.setEvidence;
  repair = finish.repair;
  ciLog = finish.ciLog;
  block = finish.block;
  settle = finish.settle;
  restore = finish.restore;
  revokeAutoMerge = finish.revokeAutoMerge;
  disableAutoMerge = finish.disableAutoMerge;
  linkTrail = finish.linkTrail;
}

