import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { LoopDarkGateName, LoopDarkLimits } from "@ancientvoid/contracts";
import { evaluateChecks, parsePrList, parsePrView, PR_FIELDS, PR_VIEW_FIELDS, type Check, type PullRequest } from "./github.ts";
import { runId } from "./block-text.ts";
import { clip, firstLine } from "./gates.ts";
import { type CommandResult } from "./shell.ts";
import { Blocked, Closed, sleep, NETWORK_TRIES, LOG_CHARS, PUSH_TIMEOUT_MS } from "./dark-support.ts";
import type { DarkRunApi } from "./dark-api.ts";

export async function publish(this: DarkRunApi): Promise<void> {
  const limits = await this.allow("merge");
  const head = this.h.cursor.headSha!;
  let pr = await this.findPr(limits);
  if (pr === "merged") return;
  if (!pr) {
    await this.unchanged();
    // Vor dem Push merken: nach einem Absturz gilt dieser Stand als eigener.
    this.h.cursor.pushed = [...new Set([...(this.h.cursor.pushed ?? []), head])];
    this.h.save();
    // Neuer Push, neue CI: der eine Neuanstoß steht wieder zur Verfügung.
    delete this.h.cursor.rerun;
    await this.push(head);
    // Nach einer Reparatur zeigt der offene PR jetzt auf den neuen Stand.
    pr = await this.findPr(limits);
    if (pr === "merged") return;
  }
  if (!pr) pr = await this.createPr(limits);
  if (pr === "merged") return;
  this.h.cursor.pr = { number: pr.number, url: pr.url };
  this.h.cursor.since = Date.now();
  this.enter("ci");
  this.gateEvent("ci", "running", `PR #${pr.number} wartet auf Checks`);
}


/**
 * Netzfehler werden wiederholt. Weist der pre-push-Hook oder ein erreichbares
 * Remote den Stand ab, ist das Arbeit: der Agent bekommt das Protokoll.
 */
export async function push(this: DarkRunApi, head: string): Promise<void> {
  const argv = ["git", "push", "origin", `${head}:refs/heads/${this.branch}`];
  let result = await this.run(argv, PUSH_TIMEOUT_MS);
  for (let attempt = 1; result.code !== 0 && attempt < NETWORK_TRIES; attempt++) {
    await this.backoff(attempt);
    await this.allow("merge");
    result = await this.run(argv, PUSH_TIMEOUT_MS);
  }
  if (result.code === 0) return;
  const reachable = (await this.run(["git", "ls-remote", "--heads", "origin"])).code === 0;
  const file = join(this.h.runDir, "push-log.txt");
  writeFileSync(file, `${result.stdout}${result.stderr}`.slice(-LOG_CHARS));
  throw new Blocked("merge", `git push fehlgeschlagen: ${firstLine(result.stderr || result.stdout)}`, reachable ? "work" : undefined, file);
}


export async function createPr(this: DarkRunApi, limits: LoopDarkLimits): Promise<PullRequest | "merged"> {
  const body = [
    `Automatischer Dark-Lauf (ADR-0129) am Ziel ${this.h.target}.`,
    "",
    `- Geprüfter Stand: ${this.h.cursor.headSha}`,
    `- Review-Session: ${this.h.cursor.review?.sessionId ?? "?"}`,
    ...(this.h.cursor.criteria ?? []).map((c) => `- [x] ${c.id}: ${clip(c.text, 160)}`),
    "- Merge nur durch den Hub-Connector nach grünen Pflicht-Checks.",
  ].join("\n");
  for (let attempt = 1; ; attempt++) {
    const result = await this.run([this.h.gh, "pr", "create", "--head", this.branch, "--base", limits.baseBranch, "--title", this.title(), "--body", body]);
    // Auch nach einem Fehler nachsehen: die Antwort kann verloren gegangen sein.
    const pr = await this.findPr(limits);
    if (pr) return pr;
    if (attempt >= NETWORK_TRIES) throw new Blocked("merge", result.code !== 0 ? `gh pr create fehlgeschlagen: ${firstLine(result.stderr)}` : "PR nach dem Anlegen nicht auffindbar");
    await this.backoff(attempt);
  }
}


export async function waitForCi(this: DarkRunApi): Promise<void> {
  await this.linkTrail();
  for (;;) {
    const pr = await this.viewPr("ci", this.h.cursor.since!);
    if (await this.judgePr(pr)) return;
    const limits = await this.allow("ci");
    const verdict = evaluateChecks(pr.checks, limits.requiredChecks);
    if (verdict.state === "red") {
      const failed = pr.checks.filter((c) => c.result === "failed");
      // Direkt nach dem Neuanstoß zeigt GitHub noch das alte Ergebnis.
      const stale = failed.length > 0 && failed.every((c) => c.url && this.h.cursor.rerun?.includes(c.url));
      if (!stale && (await this.rerunCi(failed))) continue;
      if (!stale || Date.now() - this.h.cursor.since! > limits.ciTimeoutMs) {
        const log = await this.ciLog(pr, verdict.failed);
        throw new Blocked("ci", `CI rot: ${clip(verdict.failed.join(", "), 140)}${log.summary ? ` — ${clip(log.summary, 400)}` : ""}`, "work", log.file);
      }
    }
    if (verdict.state === "green") {
      this.gateEvent("ci", "green", `Pflicht-Checks grün: ${limits.requiredChecks.join(", ")}`);
      // T96.9: Shadow endet nach CI/PR ohne Merge (AC-P96-9 / Q20).
      if (limits.promotion === "shadowed") {
        await this.shadowed(this.h.cursor.pr?.url);
        return;
      }
      this.enter("merge");
      return;
    }
    if (verdict.state === "pending" && Date.now() - this.h.cursor.since! > limits.ciTimeoutMs) throw new Blocked("ci", `CI nicht grün nach ${Math.round(limits.ciTimeoutMs / 60_000)} min: ${clip(verdict.waiting.join(", "), 100)} offen`);
    await sleep(this.h.ciPollMs);
    this.alive();
  }
}


/**
 * Ein Wackler soll keinen Reparaturversuch kosten und keinen erfundenen Fix
 * auslösen: je Push werden die roten Jobs einmal neu angestoßen.
 */
export async function rerunCi(this: DarkRunApi, failed: readonly Check[]): Promise<boolean> {
  if (this.h.cursor.rerun) return false;
  const ids = failed.map((c) => runId(c));
  if (failed.length === 0 || ids.includes(undefined)) return false;
  // Vor dem Befehl merken: nach einem Absturz wird nicht zweimal angestoßen.
  this.h.cursor.rerun = failed.map((c) => c.url!);
  this.h.save();
  for (const id of new Set(ids as string[])) {
    const result = await this.run([this.h.gh, "run", "rerun", id, "--failed"]).catch((err: unknown) => {
      if (err instanceof Closed) throw err;
      return null;
    });
    if (result?.code !== 0) return false;
  }
  this.h.cursor.since = Date.now();
  this.h.save();
  this.gateEvent("ci", "running", `rot (${clip(failed.map((c) => c.name).join(", "), 100)}) — Jobs einmal neu angestoßen`, this.h.cursor.pr?.url);
  return true;
}


export async function merge(this: DarkRunApi): Promise<void> {
  this.checkMarker();
  // T96.9: Shadow nie in den Merge-Befehl (auch nach Restart in phase=merge).
  const limits = await this.allow("merge");
  if (limits.promotion === "shadowed") {
    await this.shadowed(this.h.cursor.pr?.url);
    return;
  }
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
export async function judgePr(this: DarkRunApi, pr: PullRequest): Promise<boolean> {
  // Auch bei Not-Aus zählt ein zuvor freigegebener, vollzogener Merge als Ergebnis.
  const verdict = await this.h.gate.check();
  const known = verdict.mergeAuthorized;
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
  // ADR-0133 Nachtrag: passt der Stand nicht mehr auf die weitergelaufene Basis, ist das Arbeit.
  // Ob daraus ein Zug wird, entscheidet `repair` (Bremsen, Merge noch nicht freigegeben).
  if (verdict.ok && pr.mergeable === "CONFLICTING") throw new Blocked("merge", `PR #${pr.number} steht im Konflikt mit origin/${verdict.limits.baseBranch}`, "work", undefined, verdict.limits.baseBranch);
  return false;
}


export async function findPr(this: DarkRunApi, limits: LoopDarkLimits): Promise<PullRequest | "merged" | null> {
  const result = await this.network("merge", [this.h.gh, "pr", "list", "--head", this.branch, "--base", limits.baseBranch, "--state", "all", "--limit", "30", "--json", PR_FIELDS]);
  this.alive();
  const list = parsePrList(result.stdout);
  // Ein offener PR auf einem Stand, den dieser Lauf selbst gepusht hat, wird beim Push nachgezogen.
  const ours = new Set([this.h.cursor.headSha, ...(this.h.cursor.pushed ?? [])]);
  const stale = list.find((p) => p.state === "OPEN" && !ours.has(p.headRefOid));
  if (stale) throw new Blocked("merge", `Offener PR mit anderem Stand: ${stale.url}`);
  const own = list.find((p) => p.headRefOid === this.h.cursor.headSha);
  if (!own) return null;
  this.h.cursor.pr = { number: own.number, url: own.url };
  return (await this.judgePr(own)) ? "merged" : own;
}


/** Netzfehler dürfen bis zum Zeitlimit warten; ein unbekanntes Format nicht (Regel 6). */
export async function viewPr(this: DarkRunApi, gate: LoopDarkGateName, since: number): Promise<PullRequest> {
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
