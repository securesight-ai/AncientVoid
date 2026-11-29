import { randomBytes } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import type { AdapterContext, LoopDarkGate, LoopDarkGateName, LoopDarkLimits, LoopDarkOutcome, LoopSessionStarter } from "@ancientvoid/contracts";
import { evaluateChecks, parsePrList, parsePrView, PR_FIELDS, PR_VIEW_FIELDS, type PullRequest } from "./github.ts";
import { runCommand, type CommandResult } from "./shell.ts";

/** ADR-0129: die Phasen eines Dark-Laufs. `done` ist endgültig (K7: nichts läuft erneut). */
export type DarkPhase = "prepare" | "work" | "review" | "publish" | "ci" | "merge" | "done";

/** Teil des Loop-Cursors (K7). */
export interface DarkCursor {
  phase: DarkPhase;
  originalBranch?: string;
  baseSha?: string;
  headSha?: string;
  review?: { nonce: string; sessionId: string; since: number };
  pr?: { number: number; url: string };
  /** ADR-0132: der Branch ist als Trail verknüpft. */
  trail?: true;
  /** Beginn der laufenden Wartephase (Epoch-ms) für ihr Zeitlimit. */
  since?: number;
  outcome?: LoopDarkOutcome;
}

interface ReviewVerdict {
  status: string;
  notes?: string;
}

export interface DarkHost {
  ctx: AdapterContext;
  gate: LoopDarkGate;
  startSession: LoopSessionStarter | undefined;
  project: string;
  target: string;
  command: string;
  reviewTurns: number;
  /** Verzeichnis der State-Dateien (absolut) und sein Name relativ zum Projekt. */
  stateDir: string;
  stateDirName: string;
  /** Laufverzeichnis: Befehls-Ausgaben, gh-Hilfsprogramm, Merge-Vermerk. */
  runDir: string;
  runId: string;
  gh: string;
  pollMs: number;
  ciPollMs: number;
  cursor: DarkCursor;
  save(): void;
  closed(): boolean;
  note(kind: string, summary: string, payload: Record<string, unknown>): void;
  readReview(file: string): ReviewVerdict | null;
  tasksOpen(): string | null;
}

/** Ein rotes Gate: benannt, endgültig, nie still. */
class Blocked extends Error {
  readonly gate: LoopDarkGateName;
  constructor(gate: LoopDarkGateName, reason: string) {
    super(reason);
    this.gate = gate;
  }
}
/** Die Session wurde getrennt: kein Ergebnis, der Cursor trägt den Stand. */
class Closed extends Error {}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const clip = (s: string, max = 200) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);
const firstLine = (s: string) => clip(s.trim().split("\n")[0] ?? "", 160);

const darkBranch = (target: string): string => `ralph/${target}`;
export const reviewFileName = (target: string, nonce: string): string => `${target}-review-${nonce}-state.json`;
const mergeMarker = (runDir: string): string => join(runDir, "merge-attempt");

/** Wo gerade steht, benennt auch das Gate eines unerwarteten Fehlers. */
const GATE_OF: Record<Exclude<DarkPhase, "done">, LoopDarkGateName> = { prepare: "verify", work: "verify", review: "review", publish: "merge", ci: "ci", merge: "merge" };

export class DarkRun {
  private readonly h: DarkHost;
  private abandoned = false;
  constructor(host: DarkHost) {
    this.h = host;
  }

  get done(): boolean {
    return this.h.cursor.phase === "done";
  }

  /** Vor dem ersten Zug: sauberer Arbeitsbaum und ein frischer Branch von der Basis. */
  async prepare(): Promise<boolean> {
    if (this.h.cursor.phase !== "prepare") return !this.done;
    return this.guarded(async () => {
      const limits = await this.allow("verify");
      const branch = darkBranch(this.h.target);
      await this.ignoreStateDir();
      if ((await this.out("verify", ["git", "status", "--porcelain"])) !== "") throw new Blocked("verify", "Arbeitsbaum nicht sauber — ein Dark-Lauf übernimmt keine fremden Änderungen");
      const current = await this.out("verify", ["git", "rev-parse", "--abbrev-ref", "HEAD"]);
      await this.must("verify", ["git", "fetch", "--no-tags", "origin", limits.baseBranch]);
      const baseSha = await this.out("verify", ["git", "rev-parse", `refs/remotes/origin/${limits.baseBranch}`]);
      const local = (await this.run(["git", "rev-parse", "--verify", "--quiet", `refs/heads/${branch}`])).code === 0;
      const remote = (await this.out("verify", ["git", "ls-remote", "--heads", "origin", branch])) !== "";
      const adopted = local && !remote && current === branch && (await this.out("verify", ["git", "rev-parse", "HEAD"])) === baseSha;
      if ((local || remote) && !adopted) throw new Blocked("verify", `Branch ${branch} existiert bereits — erst von einem Menschen prüfen oder löschen`);
      if (!adopted) {
        this.h.cursor.originalBranch = current === "HEAD" ? await this.out("verify", ["git", "rev-parse", "HEAD"]) : current;
        this.h.save();
        await this.must("verify", ["git", "checkout", "--no-track", "-b", branch, baseSha]);
      }
      this.h.cursor.baseSha = baseSha;
      this.enter("work");
      this.gateEvent("verify", "running", `Branch ${branch} von origin/${limits.baseBranch} angelegt`);
    });
  }

  /** Nach jedem Agenten-Zug: ein Merge-Versuch beendet den Lauf laut. */
  async afterTurn(): Promise<boolean> {
    return this.guarded(async () => this.checkMarker());
  }

  /** Der Arbeitslauf endete ohne grünes Gate (blockiert, gestoppt, Turn-Limit, State unlesbar). */
  async fail(gate: LoopDarkGateName, reason: string): Promise<void> {
    await this.guarded(async () => {
      this.checkMarker();
      throw new Blocked(gate, reason);
    });
  }

  /** Ab grünem Arbeitsstand bis zum Merge; nach einem Neustart ab der gespeicherten Phase. */
  async conclude(): Promise<void> {
    await this.guarded(async () => {
      if (this.h.cursor.phase === "work") await this.verify();
      if (this.h.cursor.phase === "review") await this.review();
      if (this.h.cursor.phase === "publish") await this.publish();
      if (this.h.cursor.phase === "ci") await this.waitForCi();
      if (this.h.cursor.phase === "merge") await this.merge();
    });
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

  private async verify(): Promise<void> {
    const limits = await this.allow("verify");
    this.checkMarker();
    const open = this.h.tasksOpen();
    if (open) throw new Blocked("verify", open);
    const branch = darkBranch(this.h.target);
    if ((await this.out("verify", ["git", "rev-parse", "--abbrev-ref", "HEAD"])) !== branch) throw new Blocked("verify", `Arbeitsstand liegt nicht auf ${branch}`);
    if ((await this.out("verify", ["git", "status", "--porcelain"])) !== "") throw new Blocked("verify", "Nicht alles committet — der Arbeitsbaum ist nicht sauber");
    const head = await this.out("verify", ["git", "rev-parse", "HEAD"]);
    const base = this.h.cursor.baseSha!;
    if ((await this.run(["git", "merge-base", "--is-ancestor", base, head])).code !== 0) throw new Blocked("verify", "Branch steht nicht mehr auf seiner Basis (umgeschrieben)");
    await this.must("verify", ["git", "fetch", "--no-tags", "origin", limits.baseBranch]);
    const total = Number(await this.out("verify", ["git", "rev-list", "--count", `${base}..${head}`]));
    if (!(total > 0)) throw new Blocked("verify", "Keine Commits auf dem Branch — nichts zu mergen");
    await this.notOnBase(limits, base, head, total);
    const diff = await this.must("verify", ["git", "diff", "--numstat", "--no-renames", "-z", `origin/${limits.baseBranch}...${head}`]);
    let lines = 0;
    for (const entry of diff.stdout.split("\0").filter(Boolean)) {
      const [added, deleted, ...rest] = entry.split("\t");
      const path = rest.join("\t");
      if (!path) throw new Blocked("verify", "git diff --numstat: unbekanntes Format");
      if (path.startsWith(".github/")) throw new Blocked("verify", `Änderung an der CI (${clip(path, 80)}) — ein Lauf ändert nicht, was ihn freigibt`);
      if (path === this.h.stateDirName || path.startsWith(`${this.h.stateDirName}/`)) throw new Blocked("verify", `State-Datei im Commit (${clip(path, 80)})`);
      if (added === "-" || deleted === "-") throw new Blocked("verify", `Binärdatei im Diff (${clip(path, 80)}) — Größe nicht prüfbar`);
      lines += Number(added) + Number(deleted);
    }
    if (!(lines <= limits.maxDiffLines)) throw new Blocked("verify", `Diff zu groß: ${lines} Zeilen, erlaubt ${limits.maxDiffLines}`);
    this.h.cursor.headSha = head;
    this.gateEvent("verify", "green", `${total} Commit(s), ${lines} Zeilen`);
    this.enter("review");
  }

  /** ADR-0129 §3: frische State-Datei, Zeitlimit, nur `wartend` ist grün. */
  private async review(): Promise<void> {
    const limits = await this.allow("review");
    let review = this.h.cursor.review;
    if (!review) {
      if (!this.h.startSession) throw new Blocked("review", "Kein Review-Starter — ohne Review-Rolle wird nicht gemergt");
      const nonce = randomBytes(8).toString("hex");
      const started = await this.h.startSession({
        project: this.h.project,
        goal: `Ralph Dark-Review: ${this.h.target}`,
        options: {
          target: this.h.target,
          command: this.h.command,
          role: "review",
          maxTurns: String(this.h.reviewTurns),
          darkRun: this.h.runId,
          reviewRun: nonce,
          reviewRange: `${this.h.cursor.baseSha}...${this.h.cursor.headSha}`,
        },
      });
      this.alive();
      if ("error" in started) throw new Blocked("review", `Review nicht startbar: ${firstLine(started.error)}`);
      review = { nonce, sessionId: started.sessionId, since: Date.now() };
      this.h.cursor.review = review;
      this.h.save();
      this.h.note("loop.review", `ralph-hub dark: Review gestartet (Session ${started.sessionId.slice(0, 8)}…)`, { source: "ralph-hub", epic: this.h.target, reviewSession: started.sessionId });
      this.gateEvent("review", "running", "Review läuft");
    }
    const file = join(this.h.stateDir, reviewFileName(this.h.target, review.nonce));
    for (;;) {
      this.alive();
      this.checkMarker();
      const verdict = this.h.readReview(file);
      if (verdict) {
        const ok = verdict.status === "wartend";
        const summary = verdict.notes ?? "ohne Fazit";
        this.h.note("loop.review", `ralph-hub dark: Review ${ok ? "grün" : `rot (${clip(verdict.status, 40)})`}: ${summary}`, { source: "ralph-hub", epic: this.h.target, reviewSession: review.sessionId, ok });
        if (!ok) throw new Blocked("review", `Review ${clip(verdict.status, 40)}: ${summary}`);
        break;
      }
      if (Date.now() - review.since > limits.reviewTimeoutMs) throw new Blocked("review", `Review ohne Fazit nach ${Math.round(limits.reviewTimeoutMs / 60_000)} min`);
      await sleep(this.h.pollMs);
      await this.allow("review");
    }
    await this.unchanged();
    this.gateEvent("review", "green", "Review grün, Stand unverändert");
    this.enter("publish");
  }

  private async publish(): Promise<void> {
    const limits = await this.allow("merge");
    const head = this.h.cursor.headSha!;
    const branch = darkBranch(this.h.target);
    let pr = await this.findPr(limits);
    if (pr === "merged") return;
    if (!pr) {
      await this.unchanged();
      await this.must("merge", ["git", "push", "origin", `${head}:refs/heads/${branch}`]);
      this.alive();
      const body = [
        `Automatischer Dark-Lauf (ADR-0129) am Ziel ${this.h.target}.`,
        "",
        `- Geprüfter Stand: ${head}`,
        `- Review-Session: ${this.h.cursor.review?.sessionId ?? "?"}`,
        "- Merge nur durch den Hub-Connector nach grünen Pflicht-Checks.",
      ].join("\n");
      await this.must("merge", [this.h.gh, "pr", "create", "--head", branch, "--base", limits.baseBranch, "--title", this.title(), "--body", body]);
      this.alive();
      pr = await this.findPr(limits);
      if (pr === "merged") return;
      if (!pr) throw new Blocked("merge", "PR nach dem Anlegen nicht auffindbar");
    }
    this.h.cursor.pr = { number: pr.number, url: pr.url };
    this.h.cursor.since = Date.now();
    this.enter("ci");
    this.gateEvent("ci", "running", `PR #${pr.number} wartet auf Checks`);
  }

  private async waitForCi(): Promise<void> {
    await this.linkTrail();
    for (;;) {
      const pr = await this.viewPr("ci", this.h.cursor.since!);
      if (await this.judgePr(pr)) return;
      const limits = await this.allow("ci");
      const verdict = evaluateChecks(pr.checks, limits.requiredChecks);
      if (verdict.state === "red") throw new Blocked("ci", `CI rot: ${clip(verdict.failed.join(", "), 140)}`);
      if (verdict.state === "green") {
        this.gateEvent("ci", "green", `Pflicht-Checks grün: ${limits.requiredChecks.join(", ")}`);
        this.enter("merge");
        return;
      }
      if (Date.now() - this.h.cursor.since! > limits.ciTimeoutMs) throw new Blocked("ci", `CI nicht grün nach ${Math.round(limits.ciTimeoutMs / 60_000)} min: ${clip(verdict.waiting.join(", "), 100)} offen`);
      await sleep(this.h.ciPollMs);
      this.alive();
    }
  }

  private async merge(): Promise<void> {
    this.checkMarker();
    if (await this.judgePr(await this.viewPr("merge", Date.now()))) return;
    // Zweiter Versuch, solange der Branch sicher noch existiert.
    await this.linkTrail();
    const verdict = await this.h.gate.authorizeMerge();
    this.alive();
    if (!verdict.ok) throw new Blocked("merge", verdict.reason);
    // Unmittelbar vor dem Befehl: derselbe Stand und weiterhin grün.
    const pr = await this.viewPr("merge", Date.now());
    if (await this.judgePr(pr)) return;
    if (evaluateChecks(pr.checks, verdict.limits.requiredChecks).state !== "green") throw new Blocked("ci", "Checks vor dem Merge nicht mehr grün");
    this.gateEvent("merge", "running", `Merge-Befehl für PR #${pr.number}`);
    const result = await this.run([this.h.gh, "pr", "merge", String(pr.number), "--auto", "--merge", "--match-head-commit", this.h.cursor.headSha!, "--subject", this.title()]);
    const since = Date.now();
    for (;;) {
      if (await this.judgePr(await this.viewPr("merge", since))) return;
      if (result.code !== 0) throw new Blocked("merge", `gh pr merge abgelehnt: ${firstLine(result.stderr)}`);
      const limits = await this.allow("merge");
      if (Date.now() - since > limits.ciTimeoutMs) throw new Blocked("merge", `PR nicht gemergt nach ${Math.round(limits.ciTimeoutMs / 60_000)} min`);
      await sleep(this.h.ciPollMs);
      this.alive();
    }
  }

  // ── Prüfungen ────────────────────────────────────────────────────────────

  /**
   * Urteil über den PR-Zustand: `true`, wenn der Lauf damit gemergt beendet ist.
   * Alles, was der Connector nicht selbst freigegeben hat, ist rot.
   */
  private async judgePr(pr: PullRequest): Promise<boolean> {
    // Auch bei Not-Aus zählt ein zuvor freigegebener, vollzogener Merge als Ergebnis.
    const { mergeAuthorized: known } = await this.h.gate.check();
    this.alive();
    if (pr.headRefOid !== this.h.cursor.headSha) throw new Blocked("review", "PR-Stand weicht vom geprüften Stand ab");
    if (pr.state === "MERGED") {
      if (!known) throw new Blocked("merge", "Merge außerhalb des Connectors: PR ist bereits gemergt");
      await this.merged(pr.url);
      return true;
    }
    if (pr.state === "CLOSED") throw new Blocked("merge", "PR wurde geschlossen");
    if (pr.autoMerge && !known) {
      this.h.cursor.pr = { number: pr.number, url: pr.url };
      await this.disableAutoMerge();
      throw new Blocked("merge", "Auto-Merge wurde außerhalb des Connectors aktiviert");
    }
    return false;
  }

  private async findPr(limits: LoopDarkLimits): Promise<PullRequest | "merged" | null> {
    const branch = darkBranch(this.h.target);
    const result = await this.must("merge", [this.h.gh, "pr", "list", "--head", branch, "--base", limits.baseBranch, "--state", "all", "--limit", "30", "--json", PR_FIELDS]);
    this.alive();
    const list = parsePrList(result.stdout);
    const stale = list.find((p) => p.state === "OPEN" && p.headRefOid !== this.h.cursor.headSha);
    if (stale) throw new Blocked("merge", `Offener PR mit anderem Stand: ${stale.url}`);
    const own = list.find((p) => p.headRefOid === this.h.cursor.headSha);
    if (!own) return null;
    this.h.cursor.pr = { number: own.number, url: own.url };
    return (await this.judgePr(own)) ? "merged" : own;
  }

  /** Netzfehler dürfen bis zum Zeitlimit warten; ein unbekanntes Format nicht (Regel 6). */
  private async viewPr(gate: LoopDarkGateName, since: number): Promise<PullRequest> {
    let lastError = "";
    for (;;) {
      let result: CommandResult | null = null;
      let failure = "";
      try {
        result = await this.run([this.h.gh, "pr", "view", String(this.h.cursor.pr!.number), "--json", PR_VIEW_FIELDS]);
        if (result.code !== 0) failure = `gh pr view fehlgeschlagen: ${firstLine(result.stderr)}`;
      } catch (err) {
        if (err instanceof Closed) throw err;
        failure = err instanceof Error ? firstLine(err.message) : "gh pr view fehlgeschlagen";
      }
      if (result && !failure) {
        if (lastError) this.h.note("loop.recovered", "ralph-hub dark: GitHub wieder erreichbar", { reason: lastError });
        return parsePrView(result.stdout);
      }
      if (failure !== lastError) this.h.note("loop.broken", `ralph-hub dark: ${failure}`, { reason: failure });
      lastError = failure;
      const limits = await this.allow(gate);
      if (Date.now() - since > limits.ciTimeoutMs) throw new Blocked(gate, `GitHub nicht erreichbar: ${failure}`);
      await sleep(this.h.ciPollMs);
      this.alive();
    }
  }

  /** Commits dieses Laufs liegen schon auf der Basis → jemand hat am Connector vorbei gemergt. */
  private async notOnBase(limits: LoopDarkLimits, base: string, head: string, total: number): Promise<void> {
    const missing = Number(await this.out("verify", ["git", "rev-list", "--count", head, `^origin/${limits.baseBranch}`, `^${base}`]));
    if (missing < total) throw new Blocked("merge", `Merge außerhalb des Connectors: Commits des Laufs liegen schon auf ${limits.baseBranch} (oder die Basis wurde eingemischt)`);
  }

  private async unchanged(): Promise<void> {
    this.checkMarker();
    const head = await this.out("review", ["git", "rev-parse", "HEAD"]);
    const branch = await this.out("review", ["git", "rev-parse", "--abbrev-ref", "HEAD"]);
    const dirty = await this.out("review", ["git", "status", "--porcelain"]);
    if (head !== this.h.cursor.headSha || branch !== darkBranch(this.h.target) || dirty !== "") throw new Blocked("review", "Stand nach der Prüfung geändert — geprüft ist nicht, was gemergt würde");
    const limits = await this.allow("review");
    await this.must("review", ["git", "fetch", "--no-tags", "origin", limits.baseBranch]);
    const base = this.h.cursor.baseSha!;
    await this.notOnBase(limits, base, head, Number(await this.out("review", ["git", "rev-list", "--count", `${base}..${head}`])));
  }

  private checkMarker(): void {
    const marker = mergeMarker(this.h.runDir);
    if (!existsSync(marker)) return;
    const call = firstLine(readFileSync(marker, "utf8"));
    this.h.note("loop.broken", `ralph-hub dark: Agent hat einen Merge versucht (${call})`, { reason: "Merge-Versuch durch den Agenten" });
    throw new Blocked("merge", `Agent hat selbst gemergt bzw. es versucht: ${call}`);
  }

  // ── Ende ─────────────────────────────────────────────────────────────────

  private async merged(prUrl: string): Promise<void> {
    this.gateEvent("merge", "green", "gemergt", prUrl);
    // Erst aufräumen, dann buchen: mit dem Ergebnis ist der Checkout wieder frei.
    await this.restore(true);
    this.settle({ result: "merged", prUrl });
  }

  private async block(gate: LoopDarkGateName, reason: string): Promise<void> {
    if (this.h.cursor.phase === "merge") await this.revokeAutoMerge();
    const prUrl = this.h.cursor.pr?.url;
    this.gateEvent(gate, "red", reason, prUrl);
    await this.restore(false);
    this.settle({ result: "blocked", gate, reason: clip(reason, 300), ...(prUrl ? { prUrl } : {}) });
  }

  private settle(outcome: LoopDarkOutcome): void {
    this.h.cursor.outcome = outcome;
    this.h.cursor.phase = "done";
    this.h.save();
    this.h.gate.settle(outcome);
    this.report(outcome);
  }

  /** Das Endergebnis als Ereignis — auch beim Wiederanlauf eines beendeten Laufs. */
  report(outcome: LoopDarkOutcome): void {
    const reason = outcome.result === "merged" ? "Dark-Lauf gemergt" : `Dark-Lauf blockiert am Gate ${outcome.gate}: ${outcome.reason}`;
    this.h.note("loop.notify", `ralph-hub: ${reason}`, {
      source: "ralph-hub",
      epic: this.h.target,
      mode: "dark",
      status: outcome.result,
      level: outcome.result === "merged" ? "1" : "2",
      reason: clip(reason),
      ...(outcome.result === "blocked" ? { gate: outcome.gate } : {}),
      ...(outcome.prUrl ? { prUrl: clip(outcome.prUrl, 300) } : {}),
    });
  }

  /** Den Checkout zurückgeben; nach einem roten Gate bleibt der Branch zur Ansicht stehen. */
  private async restore(merged: boolean): Promise<void> {
    const original = this.h.cursor.originalBranch;
    if (!original || this.h.closed()) return;
    try {
      const status = await this.run(["git", "status", "--porcelain"]);
      if (status.code !== 0 || status.stdout.trim() !== "") return;
      if ((await this.run(["git", "checkout", original])).code !== 0) return;
      if (merged) await this.run(["git", "branch", "-D", darkBranch(this.h.target)]);
    } catch (err) {
      this.h.ctx.log("warn", "dark: checkout not restored", { error: String(err) });
    }
  }

  /** Nur nach erteilter Freigabe kann der eigene Merge-Befehl gelaufen sein. */
  private async revokeAutoMerge(): Promise<void> {
    if ((await this.h.gate.check()).mergeAuthorized) await this.disableAutoMerge();
  }

  private async disableAutoMerge(): Promise<void> {
    const pr = this.h.cursor.pr;
    if (!pr) return;
    const failure = await runCommand(this.h.ctx, this.h.runDir, [this.h.gh, "pr", "merge", String(pr.number), "--disable-auto"], 120_000).then(
      (r) => (r.code === 0 ? null : firstLine(r.stderr)),
      (err: unknown) => String(err),
    );
    if (failure !== null) this.h.note("loop.broken", `ralph-hub dark: Auto-Merge von PR #${pr.number} nicht abschaltbar — bitte prüfen (${clip(failure, 80)})`, { reason: `Auto-Merge #${pr.number} offen` });
  }

  /** ADR-0132: Sichtbarkeit neben Git, nie ein Gate. Übersprungen wird laut. */
  private async linkTrail(): Promise<void> {
    const pr = this.h.cursor.pr;
    if (this.h.cursor.trail || !this.h.gate.linkTrail || !pr) return;
    const result = await this.h.gate
      .linkTrail({ branch: darkBranch(this.h.target), prUrl: pr.url })
      .catch((err: unknown) => ({ linked: false, detail: err instanceof Error ? firstLine(err.message) : "unbekannter Fehler" }));
    this.alive();
    if (result.linked) {
      this.h.cursor.trail = true;
      this.h.save();
    }
    this.h.note("loop.trail", `ralph-hub dark: ${result.linked ? "Entire-Trail" : "Entire-Trail übersprungen"} — ${clip(result.detail, 140)}`, {
      source: "ralph-hub",
      epic: this.h.target,
      mode: "dark",
      linked: result.linked,
      detail: clip(result.detail),
    });
  }

  // ── Hilfen ───────────────────────────────────────────────────────────────

  private enter(phase: DarkPhase): void {
    this.h.cursor.phase = phase;
    this.h.save();
  }

  /** `.ralph/` bleibt lokal ausgeblendet, ohne die `.gitignore` des Projekts zu ändern. */
  private async ignoreStateDir(): Promise<void> {
    if (isAbsolute(this.h.stateDirName)) return;
    const path = resolve(this.h.ctx.workdir, await this.out("verify", ["git", "rev-parse", "--git-path", "info/exclude"]));
    const line = `/${this.h.stateDirName}/`;
    const current = existsSync(path) ? readFileSync(path, "utf8") : "";
    if (current.split("\n").includes(line)) return;
    mkdirSync(dirname(path), { recursive: true });
    appendFileSync(path, `${current && !current.endsWith("\n") ? "\n" : ""}${line}\n`);
  }

  private async allow(gate: LoopDarkGateName): Promise<LoopDarkLimits> {
    const verdict = await this.h.gate.check();
    this.alive();
    if (!verdict.ok) throw new Blocked(gate, verdict.reason);
    return verdict.limits;
  }

  private alive(): void {
    if (this.abandoned || this.h.closed()) throw new Closed();
  }

  private title(): string {
    return `! ${/^BUG-/i.test(this.h.target) ? "B" : "F"} ralph: Dark-Lauf ${this.h.target}`;
  }

  private async run(argv: string[]): Promise<CommandResult> {
    this.alive();
    const result = await runCommand(this.h.ctx, this.h.runDir, argv, 120_000);
    this.alive();
    return result;
  }

  private async must(gate: LoopDarkGateName, argv: string[]): Promise<CommandResult> {
    const result = await this.run(argv);
    if (result.code !== 0) {
      const blob = await this.h.ctx.blob(result.stderr || result.stdout || "(keine Ausgabe)").catch(() => null);
      if (blob) this.h.note("loop.report", `ralph-hub dark: Ausgabe von ${argv[1] ?? argv[0]}`, { blob: blob.hash });
      throw new Blocked(gate, `${clip(argv.slice(0, 3).join(" "), 60)} fehlgeschlagen: ${firstLine(result.stderr)}`);
    }
    return result;
  }

  private async out(gate: LoopDarkGateName, argv: string[]): Promise<string> {
    return (await this.must(gate, argv)).stdout.trim();
  }

  private gateEvent(name: LoopDarkGateName, state: "running" | "green" | "red", detail: string, prUrl?: string): void {
    this.h.note("loop.progress", `ralph-hub dark: Gate ${name} ${state === "green" ? "grün" : state === "red" ? "rot" : "läuft"} — ${detail}`, {
      source: "ralph-hub",
      epic: this.h.target,
      mode: "dark",
      gate: { name, state, detail: clip(detail) },
      ...(prUrl ? { prUrl: clip(prUrl, 300) } : {}),
    });
  }

  /** Alles, was die Pipeline beendet, läuft hier durch: rotes Gate, Fehler, Trennung. */
  private async guarded(step: () => Promise<void> | void): Promise<boolean> {
    if (this.done) return false;
    try {
      await step();
      return !this.done;
    } catch (err) {
      if (err instanceof Closed || this.abandoned || this.h.closed()) return false;
      const phase = this.h.cursor.phase as Exclude<DarkPhase, "done">;
      const blocked = err instanceof Blocked ? err : new Blocked(GATE_OF[phase] ?? "merge", err instanceof Error ? firstLine(err.message) : "unbekannter Fehler");
      await this.block(blocked.gate, blocked.message);
      return false;
    }
  }
}
