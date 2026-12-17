import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { LoopDarkGateName, LoopDarkOutcome } from "@ancientvoid/contracts";
import { type PullRequest } from "./github.ts";
import { annotationsToText, checkRunId, runId, sameBlockReason } from "./block-text.ts";
import { clip, firstLine } from "./gates.ts";
import { runCommand } from "./shell.ts";
import type { Blocked} from "./dark-support.ts";
import { Closed, LOG_CHARS, COMMAND_TIMEOUT_MS } from "./dark-support.ts";
import type { DarkFeedback, Slice } from "./dark-types.ts";
import type { DarkRunApi } from "./dark-api.ts";

/** EPIC-P105: ein Slice ist gemergt — sichtbar, gebucht, der nächste darf folgen. */
export async function sliceMerged(this: DarkRunApi, slice: Slice, prUrl: string): Promise<void> {
  slice.phase = "merged";
  this.h.cursor.pr = { number: slice.pr!.number, url: prUrl };
  this.h.save();
  this.gateEvent("merge", "green", `gemergt — ${slice.id}`, prUrl, slice);
}


/** Alle Slices sind gemergt: aufräumen, belegen, den Lauf als gemergt beenden. */
export async function finishRun(this: DarkRunApi): Promise<void> {
  const slices = this.h.cursor.slices ?? [];
  const prUrl = slices.at(-1)!.pr!.url;
  const waiting = this.h.waiting();
  if (waiting) this.h.note("loop.info", `ralph-hub dark: gemergt — ${waiting}`, { source: "ralph-hub", epic: this.h.target, mode: "dark", waiting });
  // Erst aufräumen, dann buchen: mit dem Ergebnis ist der Checkout wieder frei.
  await this.restore(true);
  await this.setEvidence();
  this.settle({ result: "merged", prUrl });
}


/**
 * EPIC-P96 T96.9: Shadow-Abschluss nach grüner CI — Verdict/PR ja, Merge nie.
 * `loop.verdict` / `loop.shadow` für Watch/Parität; Worktree bleibt wie bei blocked.
 */
export async function shadowed(this: DarkRunApi, prUrl?: string): Promise<void> {
  const head = this.h.cursor.headSha;
  const detail = "Shadow-Promotion: Gates bis CI grün, Merge unterbleibt";
  this.h.note("loop.verdict", `ralph-hub dark: ${detail}`, {
    source: "ralph-hub",
    epic: this.h.target,
    mode: "dark",
    kind: "loop.verdict",
    decision: "merge",
    promotion: "shadowed",
    ...(head ? { candidateSha: head } : {}),
    ...(prUrl ? { prUrl: clip(prUrl, 300) } : {}),
  });
  this.h.note("loop.shadow", "ralph-hub dark: Shadow-Parität — Merge unterbleibt", {
    source: "ralph-hub",
    epic: this.h.target,
    mode: "dark",
    kind: "loop.shadow",
    mergeAgreement: true,
    blockAgreement: true,
    unknownCount: 0,
    invalidatedByRevert: false,
    watchComplete: true,
    promotion: "shadowed",
    ...(head ? { candidateSha: head } : {}),
    ...(prUrl ? { prUrl: clip(prUrl, 300) } : {}),
  });
  this.gateEvent("merge", "green", "shadowed — kein Merge", prUrl);
  await this.restore(false);
  this.settle({
    result: "shadowed",
    reason: detail,
    ...(prUrl ? { prUrl } : {}),
  });
}


/**
 * Abschluss-Wächter (Nutzerauftrag 02.12.2026): die Checkbox ist Ausgabe des Gates. Nach dem
 * Merge setzt der Hub den Beleg im Epic (Docs-PR über scripts/finish-gate.mjs tick); der Agent
 * hakt selbst nichts ab (Regel K3 in check:epics). Fehlt das Skript im Projekt oder scheitert
 * der Aufruf, bleibt es laut bei einer Notiz — der Merge selbst steht.
 */
export async function setEvidence(this: DarkRunApi): Promise<void> {
  const script = join(this.h.project, "scripts", "finish-gate.mjs");
  const pr = this.h.cursor.pr;
  const tasks = [...new Set(this.h.doneTasks())].filter((t) => (this.h.cursor.tasks ?? []).includes(t)).slice(0, 60);
  const base = { source: "ralph-hub", epic: this.h.target, mode: "dark" };
  if (!existsSync(script) || !pr || tasks.length === 0) {
    const reason = !existsSync(script) ? "finish-gate.mjs fehlt im Projekt" : !pr ? "kein PR" : "keine erledigte Aufgabe";
    this.h.note("loop.evidence", `ralph-hub dark: Beleg im Epic nicht gesetzt — ${reason}`, { ...base, ok: false, reason, tasks: tasks.length });
    return;
  }
  const result = await this.run(["env", `FINISH_GATE_GH=${this.h.gh}`, process.execPath, script, "tick", "--pr", String(pr.number), "--epic", this.h.target.replace(/^EPIC-/, ""), "--tasks", tasks.join(",")], COMMAND_TIMEOUT_MS * 2, this.h.project).catch((err: unknown) => {
    if (err instanceof Closed) throw err;
    return null;
  });
  if (result?.code === 0) this.h.note("loop.evidence", `ralph-hub dark: Beleg im Epic gesetzt für ${tasks.length} Aufgabe(n) — Docs-PR`, { ...base, ok: true, tasks: tasks.length, result: clip(firstLine(result.stdout), 300) });
  else this.h.note("loop.evidence", "ralph-hub dark: Beleg im Epic nicht gesetzt", { ...base, ok: false, tasks: tasks.length, reason: clip(firstLine(result?.stderr ?? "unbekannt"), 200) });
}


/**
 * ADR-0133: ein rotes Gate selbst heilen — begrenzt vom Hub, nie bei Not-Aus
 * und nie, nachdem der Merge freigegeben war.
 */
export async function repair(this: DarkRunApi, blocked: Blocked): Promise<boolean> {
  if (!blocked.retry) return false;
  const verdict = await this.h.gate.check();
  this.alive();
  const used = this.h.cursor.repairs ?? 0;
  const slice = blocked.slice === undefined ? undefined : this.h.cursor.slices?.find((s) => s.id === blocked.slice);
  // Nie an einem Slice, dessen Merge freigegeben war.
  if (!verdict.ok || (slice ? slice.authorized === true : verdict.mergeAuthorized) || used >= verdict.limits.maxRepairs) return false;
  // BUG-0338: zweimal derselbe Block → sofort halten, kein weiteres REPAIR-Budget verbrennen.
  const previous = this.h.cursor.feedback;
  if (previous && previous.gate === blocked.gate && sameBlockReason(previous.reason, blocked.message)) return false;
  const attempt = used + 1;
  this.gateEvent(blocked.gate, "red", blocked.message, slice?.pr?.url ?? this.h.cursor.pr?.url);
  this.h.note("loop.repair", `ralph-hub dark: Versuch ${attempt} von ${verdict.limits.maxRepairs} (${blocked.retry === "review" ? "neue Review" : "nacharbeiten"}) — Gate ${blocked.gate}: ${clip(blocked.message, 90)}`, {
    source: "ralph-hub",
    epic: this.h.target,
    mode: "dark",
    attempt,
    of: verdict.limits.maxRepairs,
    retry: blocked.retry,
    gate: blocked.gate,
    reason: clip(blocked.message),
  });
  this.h.cursor.repairs = attempt;
  if (blocked.retry === "review") {
    // Nur die Review läuft erneut: am selben Stand desselben Slices.
    if (slice) delete slice.review;
    else delete this.h.cursor.review;
    return true;
  }
  const feedback: DarkFeedback = { gate: blocked.gate, reason: clip(blocked.message, 600), ...(blocked.log ? { log: blocked.log } : {}), ...(blocked.syncBase ? { syncBase: blocked.syncBase } : {}) };
  this.h.cursor.feedback = feedback;
  this.h.reopen(feedback);
  if (slice) slice.rework = true;
  else this.enter("work");
  this.pendingWork = true;
  return true;
}


/**
 * Fehlerbild der roten Checks für den Agenten. Zuerst die Annotationen der Checks (eine
 * `::error::` je Guard seit ci.yml) — kurz, und sie landen im Grund des Blocks. Ohne
 * Annotationen (altes Workflow-Layout) das Protokoll-Ende wie bisher. Vorher bekam der
 * Agent die letzten 1 MB eines Compound-Steps, dessen Ende grüner Test-Output ist — der
 * eigentliche Fehler (zeile 299 von 9.284) lag außerhalb: REPAIR-3/4 am P96-Lauf.
 */
export async function ciLog(this: DarkRunApi, pr: PullRequest, failed: readonly string[]): Promise<{ file?: string; summary: string }> {
  const checks = pr.checks.filter((c) => c.result === "failed" && failed.includes(c.name));
  let text = "";
  for (const c of checks.slice(0, 4)) {
    const id = checkRunId(c);
    if (!id) continue;
    const result = await this.run([this.h.gh, "api", `repos/{owner}/{repo}/check-runs/${id}/annotations`]).catch((err: unknown) => {
      if (err instanceof Closed) throw err;
      return null;
    });
    if (result?.code === 0) text += annotationsToText(result.stdout, c.name);
  }
  if (text) {
    const file = join(this.h.runDir, "ci-log.txt");
    writeFileSync(file, text);
    return { file, summary: text.trim() };
  }
  const ids = [...new Set(checks.flatMap((c) => runId(c) ?? []))].slice(0, 3);
  let log = "";
  for (const id of ids) {
    const result = await this.run([this.h.gh, "run", "view", id, "--log-failed"]).catch((err: unknown) => {
      if (err instanceof Closed) throw err;
      return null;
    });
    if (result?.code === 0) log += result.stdout;
  }
  if (!log) return { summary: "" };
  const file = join(this.h.runDir, "ci-log.txt");
  writeFileSync(file, log.slice(-LOG_CHARS));
  return { file, summary: "" };
}


export async function block(this: DarkRunApi, gate: LoopDarkGateName, reason: string): Promise<void> {
  await this.revokeAutoMerge();
  const prUrl = this.h.cursor.pr?.url;
  this.gateEvent(gate, "red", reason, prUrl);
  await this.restore(false);
  this.settle({ result: "blocked", gate, reason: clip(reason, 300), ...(prUrl ? { prUrl } : {}) });
}


export function settle(this: DarkRunApi, outcome: LoopDarkOutcome): void {
  this.h.cursor.outcome = outcome;
  this.h.cursor.phase = "done";
  this.h.save();
  this.h.gate.settle(outcome);
  this.report(outcome);
}


/** Den Checkout zurückgeben; nach einem roten Gate bleibt der Branch zur Ansicht stehen. */
export async function restore(this: DarkRunApi, merged: boolean): Promise<void> {
  const workDir = this.h.cursor.workDir;
  // ADR-0141: der Projekt-Checkout wurde nie berührt. Nach dem Merge räumt der Lauf seinen Worktree weg;
  // nach einem roten Gate bleibt er für „Weiter“ und zur Ansicht stehen.
  if (workDir) {
    if (merged && !this.h.closed()) {
      try {
        await this.clearWorktree(workDir, this.branch);
      } catch (err) {
        this.h.ctx.log("warn", "dark: worktree not removed", { error: String(err) });
      }
    }
    return;
  }
  const original = this.h.cursor.originalBranch;
  if (!original || this.h.closed()) return;
  try {
    const status = await this.run(["git", "status", "--porcelain"]);
    if (status.code !== 0 || status.stdout.trim() !== "") return;
    if ((await this.run(["git", "checkout", original])).code !== 0) return;
    if (merged) await this.run(["git", "branch", "-D", this.branch]);
  } catch (err) {
    this.h.ctx.log("warn", "dark: checkout not restored", { error: String(err) });
  }
}


/** Nur nach erteilter Freigabe kann der eigene Merge-Befehl gelaufen sein — je Slice (EPIC-P105). */
export async function revokeAutoMerge(this: DarkRunApi): Promise<void> {
  for (const slice of this.h.cursor.slices ?? []) if (slice.phase === "merge" && slice.authorized && slice.pr) await this.disableAutoMerge(slice);
}


export async function disableAutoMerge(this: DarkRunApi, slice: Slice): Promise<void> {
  const pr = slice.pr;
  if (!pr) return;
  const failure = await runCommand(this.h.ctx, this.h.runDir, [this.h.gh, "pr", "merge", String(pr.number), "--disable-auto"], 120_000).then(
    (r) => (r.code === 0 ? null : firstLine(r.stderr)),
    (err: unknown) => String(err),
  );
  if (failure !== null) this.h.note("loop.broken", `ralph-hub dark: Auto-Merge von PR #${pr.number} nicht abschaltbar — bitte prüfen (${clip(failure, 80)})`, { reason: `Auto-Merge #${pr.number} offen` });
}


/** ADR-0132: Sichtbarkeit neben Git, nie ein Gate. Übersprungen wird laut. */
export async function linkTrail(this: DarkRunApi, slice: Slice): Promise<void> {
  const pr = slice.pr;
  if (slice.trail || !this.h.gate.linkTrail || !pr) return;
  const result = await this.h.gate
    .linkTrail({ branch: slice.branch, prUrl: pr.url })
    .catch((err: unknown) => ({ linked: false, detail: err instanceof Error ? firstLine(err.message) : "unbekannter Fehler" }));
  this.alive();
  if (result.linked) {
    slice.trail = true;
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
