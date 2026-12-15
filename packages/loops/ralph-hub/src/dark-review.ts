import { randomBytes } from "node:crypto";
import { join } from "node:path";
import type { LoopDarkLimits } from "@ancientvoid/contracts";
import { clip, firstLine, guardProblem } from "./gates.ts";
import { Blocked, sleep, reviewFileName } from "./dark-support.ts";
import type { DarkRunApi } from "./dark-api.ts";

export async function verify(this: DarkRunApi): Promise<void> {
  const limits = await this.allow("verify");
  this.checkMarker();
  const open = this.h.tasksOpen();
  if (open) throw new Blocked("verify", open, "work");
  this.freezeCriteria();
  if (!this.h.cursor.criteria?.length) throw new Blocked("verify", "Plan fehlt: keine Abnahmekriterien in der State-Datei (acceptance)", "work");
  const branch = this.branch;
  if ((await this.out("verify", ["git", "rev-parse", "--abbrev-ref", "HEAD"])) !== branch) throw new Blocked("verify", `Arbeitsstand liegt nicht auf ${branch}`, "work");
  if ((await this.out("verify", ["git", "status", "--porcelain"])) !== "") throw new Blocked("verify", "Nicht alles committet — der Arbeitsbaum ist nicht sauber", "work");
  const head = await this.out("verify", ["git", "rev-parse", "HEAD"]);
  const base = this.h.cursor.baseSha!;
  if ((await this.run(["git", "merge-base", "--is-ancestor", base, head])).code !== 0) throw new Blocked("verify", "Branch steht nicht mehr auf seiner Basis (umgeschrieben)");
  await this.network("verify", ["git", "fetch", "--no-tags", "origin", limits.baseBranch]);
  const total = Number(await this.out("verify", ["git", "rev-list", "--count", `${base}..${head}`]));
  if (!(total > 0)) throw new Blocked("verify", "Keine Commits auf dem Branch — nichts zu mergen", "work");
  await this.notOnBase(limits, base, head);
  const diff = await this.must("verify", ["git", "diff", "--numstat", "--no-renames", "-z", `origin/${limits.baseBranch}...${head}`]);
  let lines = 0;
  for (const entry of diff.stdout.split("\0").filter(Boolean)) {
    const [added, deleted, ...rest] = entry.split("\t");
    const path = rest.join("\t");
    if (!path) throw new Blocked("verify", "git diff --numstat: unbekanntes Format");
    if (path.startsWith(".github/")) throw new Blocked("verify", `Änderung an der CI (${clip(path, 80)}) — ein Lauf ändert nicht, was ihn freigibt`, "work");
    if (path === this.h.stateDirName || path.startsWith(`${this.h.stateDirName}/`)) throw new Blocked("verify", `State-Datei im Commit (${clip(path, 80)})`, "work");
    if (added === "-" || deleted === "-") throw new Blocked("verify", `Binärdatei im Diff (${clip(path, 80)}) — Größe nicht prüfbar`, "work");
    lines += Number(added) + Number(deleted);
  }
  if (!(lines <= limits.maxDiffLines)) throw new Blocked("verify", `Diff zu groß: ${lines} Zeilen, erlaubt ${limits.maxDiffLines}`, "work");
  await this.guardFiles(limits, base, head);
  await this.noBaseConflict(limits, head);
  this.h.cursor.headSha = head;
  this.gateEvent("verify", "green", `${total} Commit(s), ${lines} Zeilen`);
  this.enter("review");
}


/** Wächter-Dateien und Behavior-Wächter (gates.ts): Ausnahmen stehen im Basis-Stand, nie im Lauf-Branch. */
export async function guardFiles(this: DarkRunApi, limits: LoopDarkLimits, base: string, head: string): Promise<void> {
  this.blockOn(await guardProblem(this.gateEnv(), `origin/${limits.baseBranch}`, base, head));
}


/** ADR-0129 §3: frische State-Datei, Zeitlimit, nur `wartend` ist grün. */
export async function review(this: DarkRunApi): Promise<void> {
  const limits = await this.allow("review");
  let review = this.h.cursor.review;
  if (!review) {
    if (!this.h.startSession) throw new Blocked("review", "Kein Review-Starter — ohne Review-Rolle wird nicht gemergt");
    const nonce = randomBytes(8).toString("hex");
    this.h.writeBrief(nonce);
    // Geprüft wird, was der PR auf die Basis bringt: die Änderungen des Laufs gegenüber der aktuellen Basisspitze.
    await this.network("review", ["git", "fetch", "--no-tags", "origin", limits.baseBranch]);
    const baseTip = await this.out("review", ["git", "rev-parse", "--verify", `refs/remotes/origin/${limits.baseBranch}`]);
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
        reviewRange: `${baseTip}...${this.h.cursor.headSha}`,
        ...(this.h.cursor.workDir ? { workDir: this.h.cursor.workDir } : {}),
      },
    });
    this.alive();
    if ("error" in started) throw new Blocked("review", `Review nicht startbar: ${firstLine(started.error)}`, "review");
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
      const ids = (this.h.cursor.criteria ?? []).map((c) => c.id);
      const failed = ids.filter((id) => verdict.criteria[id] === false);
      const missing = ids.filter((id) => verdict.criteria[id] === undefined);
      const ok = verdict.status === "wartend" && !verdict.noVerdict && failed.length === 0 && missing.length === 0;
      const summary = verdict.notes ?? "ohne Fazit";
      this.h.note("loop.review", `ralph-hub dark: Review ${ok ? "grün" : `rot (${clip(verdict.status, 40)})`}: ${summary}`, { source: "ralph-hub", epic: this.h.target, reviewSession: review.sessionId, ok });
      if (verdict.noVerdict) throw new Blocked("review", `Review ohne Urteil: ${summary}`, "review");
      if (failed.length > 0) throw new Blocked("review", `Abnahmekriterien nicht erfüllt: ${clip(failed.join(", "), 80)} — ${summary}`, "work");
      if (verdict.status !== "wartend") throw new Blocked("review", `Review ${clip(verdict.status, 40)}: ${summary}`, verdict.status === "blocked" ? "work" : undefined);
      if (missing.length > 0) throw new Blocked("review", `Review ohne Urteil zu: ${clip(missing.join(", "), 100)}`, "review");
      break;
    }
    if (Date.now() - review.since > limits.reviewTimeoutMs) throw new Blocked("review", `Review ohne Fazit nach ${Math.round(limits.reviewTimeoutMs / 60_000)} min`, "review");
    await sleep(this.h.pollMs);
    await this.allow("review");
  }
  await this.unchanged();
  this.gateEvent("review", "green", "Review grün, Stand unverändert");
  this.enter("publish");
}
