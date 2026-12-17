import { randomBytes } from "node:crypto";
import { join } from "node:path";
import type { LoopDarkCriterion, LoopDarkLimits } from "@ancientvoid/contracts";
import { clip, firstLine, guardProblem } from "./gates.ts";
import { Blocked, sleep, reviewFileName } from "./dark-support.ts";
import type { Slice } from "./dark-types.ts";
import type { DarkRunApi } from "./dark-api.ts";

/** Die Kriterien eines Slices: die seiner Aufgaben; was an keine Aufgabe gebunden ist (Auftrag, Plan), gilt für jeden. */
export function sliceCriteria(this: DarkRunApi, slice: Slice): LoopDarkCriterion[] {
  const tasks = this.h.cursor.tasks ?? [];
  return (this.h.cursor.criteria ?? []).filter((c) => slice.tasks.includes(c.id) || !tasks.includes(c.id));
}

/**
 * EPIC-P105 T105.3: `verify` eines Slices — sauber, auf der Basis, Wächter, und höchstens `maxDiffLines`
 * Zeilen **seit dem Slice davor**. Das Limit gilt je Aufgabe, nicht über den ganzen Lauf.
 */
export async function verify(this: DarkRunApi, slice: Slice): Promise<void> {
  const limits = await this.allow("verify");
  this.checkMarker();
  this.freezeCriteria();
  if (sliceCriteria.call(this, slice).length === 0) throw new Blocked("verify", "Plan fehlt: keine Abnahmekriterien in der State-Datei (acceptance)", "work");
  const branch = this.branch;
  if ((await this.out("verify", ["git", "rev-parse", "--abbrev-ref", "HEAD"])) !== branch) throw new Blocked("verify", `Arbeitsstand liegt nicht auf ${branch}`, "work");
  if ((await this.out("verify", ["git", "status", "--porcelain"])) !== "") throw new Blocked("verify", "Nicht alles committet — der Arbeitsbaum ist nicht sauber", "work");
  const { from, head } = slice;
  if ((await this.run(["git", "merge-base", "--is-ancestor", from, head])).code !== 0) throw new Blocked("verify", "Slice steht nicht mehr auf seinem Ausgangsstand (umgeschrieben)");
  await this.network("verify", ["git", "fetch", "--no-tags", "origin", limits.baseBranch]);
  const total = Number(await this.out("verify", ["git", "rev-list", "--count", `${from}..${head}`]));
  if (!(total > 0)) {
    // Steckt die Arbeit schon in der Basis (der Lauf hat die Basis selbst verschoben), ist sie am Connector vorbeigegangen.
    const moved = Number(await this.out("verify", ["git", "rev-list", "--count", `${this.h.cursor.baseSha}..refs/remotes/origin/${limits.baseBranch}`]));
    if (moved > 0) throw new Blocked("merge", `Merge außerhalb des Connectors: Commits des Laufs liegen schon auf ${limits.baseBranch}`);
    throw new Blocked("verify", "Keine Commits auf dem Slice — nichts zu mergen", "work");
  }
  await this.notOnBase(limits, from, head);
  const diff = await this.must("verify", ["git", "diff", "--numstat", "--no-renames", "-z", from, head]);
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
  await this.guardFiles(limits, slice);
  await this.noBaseConflict(limits, head);
  this.h.cursor.headSha = head;
  this.gateEvent("verify", "green", `${total} Commit(s), ${lines} Zeilen — ${slice.id}`, undefined, slice);
}


/** Wächter-Dateien und Behavior-Wächter (gates.ts): Ausnahmen stehen im Basis-Stand, nie im Lauf-Branch. */
export async function guardFiles(this: DarkRunApi, limits: LoopDarkLimits, slice: Slice): Promise<void> {
  this.blockOn(await guardProblem(this.gateEnv(), `origin/${limits.baseBranch}`, this.h.cursor.baseSha!, slice.head));
}

/**
 * ADR-0129 §3, EPIC-P105 T105.6: Review je Slice. Bereich sind die Änderungen seit dem Slice davor —
 * ist der schon auf der Basis, seit der aktuellen Basisspitze —, Kriterien nur die seiner Aufgaben.
 */
export async function review(this: DarkRunApi, slice: Slice): Promise<void> {
  const limits = await this.allow("review");
  const label = slice.id;
  let review = slice.review?.head === slice.head ? slice.review : undefined;
  if (!review) {
    if (!this.h.startSession) throw new Blocked("review", "Kein Review-Starter — ohne Review-Rolle wird nicht gemergt", undefined, undefined, undefined, slice.id);
    const nonce = randomBytes(8).toString("hex");
    this.h.writeBrief(nonce, sliceCriteria.call(this, slice));
    await this.network("review", ["git", "fetch", "--no-tags", "origin", limits.baseBranch]);
    // Liegt der Ausgangsstand schon auf der Basis, zählt, was der PR auf die aktuelle Basisspitze bringt.
    const onBase = (await this.run(["git", "merge-base", "--is-ancestor", slice.from, `refs/remotes/origin/${limits.baseBranch}`])).code === 0;
    const start = onBase ? await this.out("review", ["git", "merge-base", `refs/remotes/origin/${limits.baseBranch}`, slice.head]) : slice.from;
    const started = await this.h.startSession({
      project: this.h.project,
      goal: `Ralph Dark-Review: ${this.h.target} (${label})`,
      options: {
        target: this.h.target,
        command: this.h.command,
        role: "review",
        maxTurns: String(this.h.reviewTurns),
        darkRun: this.h.runId,
        reviewRun: nonce,
        reviewRange: `${start}...${slice.head}`,
        ...(this.h.cursor.workDir ? { workDir: this.h.cursor.workDir } : {}),
      },
    });
    this.alive();
    if ("error" in started) throw new Blocked("review", `Review nicht startbar: ${firstLine(started.error)}`, "review", undefined, undefined, slice.id);
    review = { nonce, sessionId: started.sessionId, since: Date.now(), head: slice.head };
    slice.review = review;
    this.h.save();
    this.h.note("loop.review", `ralph-hub dark: Review gestartet für ${label} (Session ${started.sessionId.slice(0, 8)}…)`, { source: "ralph-hub", epic: this.h.target, reviewSession: started.sessionId });
    this.gateEvent("review", "running", `Review läuft — ${label}`, undefined, slice);
  }
  const file = join(this.h.stateDir, reviewFileName(this.h.target, review.nonce));
  for (;;) {
    this.alive();
    this.checkMarker();
    const verdict = this.h.readReview(file);
    if (verdict) {
      const ids = sliceCriteria.call(this, slice).map((c) => c.id);
      const failed = ids.filter((id) => verdict.criteria[id] === false);
      const missing = ids.filter((id) => verdict.criteria[id] === undefined);
      const ok = verdict.status === "wartend" && !verdict.noVerdict && failed.length === 0 && missing.length === 0;
      const summary = verdict.notes ?? "ohne Fazit";
      this.h.note("loop.review", `ralph-hub dark: Review ${ok ? "grün" : `rot (${clip(verdict.status, 40)})`}: ${summary}`, { source: "ralph-hub", epic: this.h.target, reviewSession: review.sessionId, ok });
      if (verdict.noVerdict) throw new Blocked("review", `Review ohne Urteil: ${summary}`, "review", undefined, undefined, slice.id);
      if (failed.length > 0) throw new Blocked("review", `Abnahmekriterien nicht erfüllt: ${clip(failed.join(", "), 80)} — ${summary}`, "work", undefined, undefined, slice.id);
      if (verdict.status !== "wartend") throw new Blocked("review", `Review ${clip(verdict.status, 40)}: ${summary}`, verdict.status === "blocked" ? "work" : undefined, undefined, undefined, slice.id);
      if (missing.length > 0) throw new Blocked("review", `Review ohne Urteil zu: ${clip(missing.join(", "), 100)}`, "review", undefined, undefined, slice.id);
      break;
    }
    if (Date.now() - review.since > limits.reviewTimeoutMs) throw new Blocked("review", `Review ohne Fazit nach ${Math.round(limits.reviewTimeoutMs / 60_000)} min`, "review", undefined, undefined, slice.id);
    await sleep(this.h.pollMs);
    await this.allow("review");
  }
  await this.unchanged(slice);
  this.gateEvent("review", "green", `Review grün, Stand unverändert — ${label}`, undefined, slice);
}
