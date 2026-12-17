import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { LoopDarkGateName, LoopDarkLimits } from "@ancientvoid/contracts";
import { evaluateChecks, parsePrList, parsePrView, PR_FIELDS, PR_VIEW_FIELDS, type Check, type PullRequest } from "./github.ts";
import { runId } from "./block-text.ts";
import { clip, firstLine } from "./gates.ts";
import { type CommandResult } from "./shell.ts";
import { Blocked, Closed, sleep, NETWORK_TRIES, LOG_CHARS, PUSH_TIMEOUT_MS } from "./dark-support.ts";
import type { Slice } from "./dark-types.ts";
import { sliceCriteria } from "./dark-review.ts";
import type { DarkRunApi } from "./dark-api.ts";

/** PR-Titel eines Slices: der Titel des Laufs, dazu seine Aufgaben. */
export function sliceTitle(this: DarkRunApi, slice: Slice): string {
  return `${this.title()} — ${slice.id}`;
}

/**
 * EPIC-P105: den geprüften Slice veröffentlichen — Zweig `<Laufzweig>/<Aufgabe>` pushed, PR gegen den
 * Slice davor (der erste gegen die Basis). Ein offener PR dieses Zweigs zeigt nach dem Push auf den neuen Stand.
 */
export async function publishSlice(this: DarkRunApi, slice: Slice, limits: LoopDarkLimits): Promise<"open" | "merged"> {
  let pr = await this.findPr(slice, limits, false);
  if (pr === "merged") return "merged";
  // Kein PR oder einer auf einem älteren Stand (Nacharbeit): pushen, GitHub zieht den PR nach.
  if (!pr || pr.headRefOid !== slice.head) {
    await this.unchanged(slice);
    // Neuer Push, neue CI: der eine Neuanstoß steht wieder zur Verfügung.
    delete slice.rerun;
    this.h.save();
    await this.push(slice.head, slice.branch);
    pr = await this.findPr(slice, limits, true);
    if (pr === "merged") return "merged";
  }
  const previous = this.h.cursor.slices?.[this.h.cursor.slices.indexOf(slice) - 1];
  const base = previous && previous.phase !== "merged" ? previous.branch : limits.baseBranch;
  if (!pr) pr = await this.createPr(slice, limits, base);
  if (pr === "merged") return "merged";
  slice.pr = { number: pr.number, url: pr.url };
  this.h.cursor.pr = slice.pr;
  slice.since = Date.now();
  slice.phase = "ci";
  this.h.save();
  this.gateEvent("ci", "running", `PR #${pr.number} wartet auf Checks — ${slice.id}`, pr.url, slice);
  return "open";
}


/**
 * Netzfehler werden wiederholt. Weist der pre-push-Hook oder ein erreichbares
 * Remote den Stand ab, ist das Arbeit: der Agent bekommt das Protokoll.
 */
export async function push(this: DarkRunApi, head: string, branch: string): Promise<void> {
  const argv = ["git", "push", "origin", `${head}:refs/heads/${branch}`];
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


export async function createPr(this: DarkRunApi, slice: Slice, limits: LoopDarkLimits, base: string): Promise<PullRequest | "merged"> {
  const body = [
    `Automatischer Dark-Lauf (ADR-0129) am Ziel ${this.h.target} — Aufgabe ${slice.id}.`,
    "",
    `- Geprüfter Stand: ${slice.head}`,
    `- Review-Session: ${slice.review?.sessionId ?? "?"}`,
    ...(slice.tasks.length > 0 ? [`- Aufgaben: ${slice.tasks.join(", ")}`] : []),
    ...sliceCriteria.call(this, slice).map((c) => `- [x] ${c.id}: ${clip(c.text, 160)}`),
    "- Merge nur durch den Hub-Connector nach grünen Pflicht-Checks, in der Reihenfolge der Slices.",
  ].join("\n");
  for (let attempt = 1; ; attempt++) {
    const result = await this.run([this.h.gh, "pr", "create", "--head", slice.branch, "--base", base, "--title", this.sliceTitle(slice), "--body", body]);
    // Auch nach einem Fehler nachsehen: die Antwort kann verloren gegangen sein.
    const pr = await this.findPr(slice, limits, false);
    if (pr) return pr;
    if (attempt >= NETWORK_TRIES) throw new Blocked("merge", result.code !== 0 ? `gh pr create fehlgeschlagen: ${firstLine(result.stderr)}` : "PR nach dem Anlegen nicht auffindbar");
    await this.backoff(attempt);
  }
}

/**
 * Ein Blick auf die CI eines Slices: `wait` heißt noch offen (T105.2: der Lauf arbeitet währenddessen
 * weiter, `tick` sieht wieder nach). T96.9: Shadow endet nach grüner CI ohne Merge.
 */
export async function ciStep(this: DarkRunApi, slice: Slice): Promise<"wait" | "green" | "merged"> {
  await this.linkTrail(slice);
  for (;;) {
    const pr = await this.viewPr(slice, "ci");
    if (await this.judgePr(slice, pr)) return "merged";
    const limits = await this.allow("ci");
    const verdict = evaluateChecks(pr.checks, limits.requiredChecks);
    if (verdict.state === "red") {
      const failed = pr.checks.filter((c) => c.result === "failed");
      // Direkt nach dem Neuanstoß zeigt GitHub noch das alte Ergebnis.
      const stale = failed.length > 0 && failed.every((c) => c.url && slice.rerun?.includes(c.url));
      if (!stale && (await this.rerunCi(slice, failed))) continue;
      if (!stale || Date.now() - slice.since! > limits.ciTimeoutMs) {
        const log = await this.ciLog(pr, verdict.failed);
        throw new Blocked("ci", `CI rot: ${clip(verdict.failed.join(", "), 140)}${log.summary ? ` — ${clip(log.summary, 400)}` : ""}`, "work", log.file, undefined, slice.id);
      }
    }
    if (verdict.state === "green") {
      this.gateEvent("ci", "green", `Pflicht-Checks grün: ${limits.requiredChecks.join(", ")}`, undefined, slice);
      // T96.9: Shadow endet nach CI/PR ohne Merge (AC-P96-9 / Q20).
      if (limits.promotion === "shadowed") {
        await this.shadowed(slice.pr?.url);
        return "merged";
      }
      return "green";
    }
    if (verdict.state === "pending" && Date.now() - slice.since! > limits.ciTimeoutMs) throw new Blocked("ci", `CI nicht grün nach ${Math.round(limits.ciTimeoutMs / 60_000)} min: ${clip(verdict.waiting.join(", "), 100)} offen`, undefined, undefined, undefined, slice.id);
    return "wait";
  }
}


/**
 * Ein Wackler soll keinen Reparaturversuch kosten und keinen erfundenen Fix
 * auslösen: je Push werden die roten Jobs einmal neu angestoßen.
 */
export async function rerunCi(this: DarkRunApi, slice: Slice, failed: readonly Check[]): Promise<boolean> {
  if (slice.rerun) return false;
  const ids = failed.map((c) => runId(c));
  if (failed.length === 0 || ids.includes(undefined)) return false;
  // Vor dem Befehl merken: nach einem Absturz wird nicht zweimal angestoßen.
  slice.rerun = failed.map((c) => c.url!);
  this.h.save();
  for (const id of new Set(ids as string[])) {
    const result = await this.run([this.h.gh, "run", "rerun", id, "--failed"]).catch((err: unknown) => {
      if (err instanceof Closed) throw err;
      return null;
    });
    if (result?.code !== 0) return false;
  }
  slice.since = Date.now();
  this.h.save();
  this.gateEvent("ci", "running", `rot (${clip(failed.map((c) => c.name).join(", "), 100)}) — Jobs einmal neu angestoßen`, slice.pr?.url, slice);
  return true;
}


/**
 * Merge eines Slices — nur als erster offener Slice (`tick` hält die Reihenfolge). Ein gestapelter PR wird
 * vorher auf die Basis umgehängt; der Merge ist ein Merge-Commit (PM105-4), kein Squash über Slices.
 */
export async function merge(this: DarkRunApi, slice: Slice): Promise<void> {
  this.checkMarker();
  // T96.9: Shadow nie in den Merge-Befehl (auch nach Restart in phase=merge).
  const limits = await this.allow("merge");
  if (limits.promotion === "shadowed") {
    await this.shadowed(slice.pr?.url);
    return;
  }
  if (await this.judgePr(slice, await this.viewPr(slice, "merge"))) return;
  // Zweiter Versuch, solange der Branch sicher noch existiert.
  await this.linkTrail(slice);
  const pr0 = slice.pr!;
  const viewed = await this.viewPr(slice, "merge");
  if (viewed.base !== limits.baseBranch) {
    const moved = await this.run([this.h.gh, "pr", "edit", String(pr0.number), "--base", limits.baseBranch]);
    if (moved.code !== 0) throw new Blocked("merge", `gh pr edit fehlgeschlagen: ${firstLine(moved.stderr)}`);
  }
  const verdict = await this.h.gate.authorizeMerge(pr0);
  this.alive();
  if (!verdict.ok) throw new Blocked("merge", verdict.reason);
  slice.authorized = true;
  this.h.save();
  // Unmittelbar vor dem Befehl: derselbe Stand und weiterhin grün.
  const pr = await this.viewPr(slice, "merge");
  if (await this.judgePr(slice, pr)) return;
  if (evaluateChecks(pr.checks, verdict.limits.requiredChecks).state !== "green") throw new Blocked("ci", "Checks vor dem Merge nicht mehr grün");
  this.gateEvent("merge", "running", `Merge-Befehl für PR #${pr.number} — ${slice.id}`, undefined, slice);
  const result = await this.run([this.h.gh, "pr", "merge", String(pr.number), "--auto", "--merge", "--match-head-commit", slice.head, "--subject", this.sliceTitle(slice)]);
  const since = Date.now();
  for (;;) {
    if (await this.judgePr(slice, await this.viewPr(slice, "merge"))) return;
    if (result.code !== 0) throw new Blocked("merge", `gh pr merge abgelehnt: ${firstLine(result.stderr)}`);
    if (Date.now() - since > limits.ciTimeoutMs) throw new Blocked("merge", `PR nicht gemergt nach ${Math.round(limits.ciTimeoutMs / 60_000)} min`);
    await sleep(this.h.ciPollMs);
    this.alive();
  }
}

// ── Prüfungen ────────────────────────────────────────────────────────────


/**
 * Urteil über den PR-Zustand: `true`, wenn der Slice damit gemergt ist.
 * Alles, was der Connector nicht selbst freigegeben hat, ist rot.
 */
export async function judgePr(this: DarkRunApi, slice: Slice, pr: PullRequest): Promise<boolean> {
  // Auch bei Not-Aus zählt ein zuvor freigegebener, vollzogener Merge als Ergebnis.
  const verdict = await this.h.gate.check();
  const known = slice.authorized === true;
  this.alive();
  if (pr.state === "MERGED") {
    if (!known) {
      if (pr.headRefOid !== slice.head) throw new Blocked("merge", `PR #${pr.number} zeigt auf einen anderen Stand als der Slice — am Connector vorbei geändert`);
      throw new Blocked("merge", "Merge außerhalb des Connectors: PR ist bereits gemergt");
    }
    await this.sliceMerged(slice, pr.url);
    return true;
  }
  if (pr.headRefOid !== slice.head) throw new Blocked("review", "PR-Stand weicht vom geprüften Stand ab", undefined, undefined, undefined, slice.id);
  if (pr.state === "CLOSED") throw new Blocked("merge", "PR wurde geschlossen");
  if (pr.autoMerge && !known) {
    slice.pr = { number: pr.number, url: pr.url };
    this.h.cursor.pr = slice.pr;
    await this.disableAutoMerge(slice);
    throw new Blocked("merge", "Auto-Merge wurde außerhalb des Connectors aktiviert");
  }
  // ADR-0133 Nachtrag: passt der Stand nicht mehr auf die weitergelaufene Basis, ist das Arbeit.
  // Ob daraus ein Zug wird, entscheidet `repair` (Bremsen, Merge noch nicht freigegeben).
  if (verdict.ok && pr.mergeable === "CONFLICTING") throw new Blocked("merge", `PR #${pr.number} steht im Konflikt mit origin/${verdict.limits.baseBranch}`, "work", undefined, verdict.limits.baseBranch, slice.id);
  return false;
}


/**
 * Der PR dieses Slice-Zweigs. Zeigt er auf einen Stand in der Vorgeschichte des Slices (früherer Lauf,
 * Nacharbeit), wird er geduldet (`settled` false) oder, direkt nach dem Push, abgewartet, bis GitHub den
 * neuen Stand zeigt. Jeder andere Stand ist fremd — rot.
 */
export async function findPr(this: DarkRunApi, slice: Slice, limits: LoopDarkLimits, settled: boolean): Promise<PullRequest | "merged" | null> {
  for (let look = 0; ; look++) {
    const result = await this.network("merge", [this.h.gh, "pr", "list", "--head", slice.branch, "--state", "all", "--limit", "1", "--json", PR_FIELDS]);
    this.alive();
    const own = parsePrList(result.stdout)[0];
    if (!own) return null;
    if (own.state !== "OPEN" || own.headRefOid === slice.head) break;
    const ours = (await this.run(["git", "merge-base", "--is-ancestor", own.headRefOid, slice.head])).code === 0;
    if (!ours) throw new Blocked("merge", `Offener PR mit anderem Stand: ${own.url}`);
    if (!settled) break;
    if (look >= 10) throw new Blocked("merge", `PR #${own.number} zeigt nach dem Push weiter auf einen älteren Stand`);
    await this.backoff(1);
  }
  const own = parsePrList((await this.network("merge", [this.h.gh, "pr", "list", "--head", slice.branch, "--state", "all", "--limit", "1", "--json", PR_FIELDS])).stdout)[0]!;
  slice.pr = { number: own.number, url: own.url };
  this.h.cursor.pr = slice.pr;
  // Ein eigener älterer Stand wird nicht gerichtet, sondern gleich neu gepusht.
  if (own.state === "OPEN" && own.headRefOid !== slice.head) return own;
  return (await this.judgePr(slice, own)) ? "merged" : own;
}


/** Netzfehler dürfen bis zum Zeitlimit warten; ein unbekanntes Format nicht (Regel 6). */
export async function viewPr(this: DarkRunApi, slice: Slice, gate: LoopDarkGateName): Promise<PullRequest> {
  const since = slice.since!;
  let lastError = "";
  for (;;) {
    let result: CommandResult | null = null;
    let failure = "";
    try {
      result = await this.run([this.h.gh, "pr", "view", String(slice.pr!.number), "--json", PR_VIEW_FIELDS]);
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
    if (Date.now() - since > limits.ciTimeoutMs) throw new Blocked(gate, `GitHub nicht erreichbar: ${failure}`, undefined, undefined, undefined, slice.id);
    await sleep(this.h.ciPollMs);
    this.alive();
  }
}
