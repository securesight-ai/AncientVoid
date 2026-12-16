import type { LoopDarkGateName, LoopDarkLimits } from "@ancientvoid/contracts";
import { clip, taskGateProblem } from "./gates.ts";
import { Blocked, sleep, GATE_OF_SLICE } from "./dark-support.ts";
import type { Slice } from "./dark-types.ts";
import type { DarkRunApi } from "./dark-api.ts";

/**
 * EPIC-P105 T105.2: Slices. Der Agent arbeitet auf seinem Laufzweig; jede erledigte Aufgabe (genau: jeder
 * Zug, der Aufgaben erledigt meldet) wird an ihrem Stand abgeschnitten — eigener Zweig, eigener PR.
 * `tick` führt die offenen Slices einen Schritt; gemergt wird ein Slice erst, wenn jeder davor gemergt ist.
 */
const REF = /[^A-Za-z0-9._-]/g;
const REPAIR_TASK = /^REPAIR-\d+$/;
/** Kennung eines Slices: seine Aufgaben, als Zweigname tauglich; Arbeit ohne Aufgabe heißt `arbeit`. */
const idOf = (tasks: readonly string[]) => (tasks.length > 0 ? tasks.map((t) => t.replace(REF, "_")).join(",") : "arbeit");
export const openSlices = (slices: readonly Slice[]) => slices.filter((s) => s.phase !== "merged");

/** Der erste Slice beginnt an der Basis; ein fortgeführter Lauf dort, wo die gemergten Slices aufhören. */
async function startOf(this: DarkRunApi): Promise<string> {
  const limits = await this.allow("verify");
  await this.network("verify", ["git", "fetch", "--no-tags", "origin", limits.baseBranch]);
  return this.out("verify", ["git", "merge-base", `refs/remotes/origin/${limits.baseBranch}`, "HEAD"]);
}

/**
 * Neue erledigte Aufgaben werden Slices; ein Slice nach rotem Gate (`rework`) zieht sich auf den neuen Stand.
 * `rest`: am Ende des Laufs wird auch Arbeit ohne Aufgabe veröffentlicht.
 */
export async function cut(this: DarkRunApi, rest = false): Promise<void> {
  const slices = (this.h.cursor.slices ??= []);
  const head = await this.out("verify", ["git", "rev-parse", "HEAD"]);
  const rework = openSlices(slices).find((s) => s.rework);
  if (rework && head !== rework.head) {
    delete rework.rework;
    delete rework.review;
    delete rework.rerun;
    rework.phase = "verify";
    rework.head = head;
    this.pendingWork = false;
    // Was nach ihm schon veröffentlicht war, liegt jetzt in ihm: diese Slices gehen in ihn auf
    // (ihr Zweig und PR bleiben am Connector vorbei stehen — ein Mensch schließt sie).
    for (let i = slices.length - 1; i > slices.indexOf(rework); i--) {
      if (slices[i]!.phase !== "merged") {
        rework.tasks.unshift(...slices[i]!.tasks);
        slices.splice(i, 1);
      }
    }
  }
  const sliced = new Set(slices.flatMap((s) => s.tasks));
  // Nacharbeiten (`REPAIR-n`, ADR-0133) sind kein Slice — sie gehören dem Slice, an dem es rot wurde.
  const fresh = this.h.doneTasks().filter((t) => !sliced.has(t) && !REPAIR_TASK.test(t));
  const last = slices.at(-1);
  const from = last ? last.head : await startOf.call(this);
  if (fresh.length === 0 && !(rest && !last && head !== from)) return;
  const id = idOf(fresh);
  slices.push({ id, tasks: fresh, branch: `${this.branch}/${id}`, from, head, phase: "verify" });
  this.h.save();
}

/** Ein Schritt eines offenen Slices: prüfen und reviewen, veröffentlichen, CI, Merge — oder bis zum Warten. */
async function step(this: DarkRunApi, slice: Slice): Promise<void> {
  const slices = this.h.cursor.slices!;
  const limits = await this.allow("merge");
  try {
    await stepInner.call(this, slice, slices, limits);
  } catch (err) {
    // Rot an diesem Slice gehört ihm — auch wenn der Schritt ihn nicht nannte.
    if (err instanceof Blocked && err.slice === undefined) throw new Blocked(err.gate, err.message, err.retry, err.log, err.syncBase, slice.id);
    throw err;
  }
}

async function stepInner(this: DarkRunApi, slice: Slice, slices: Slice[], limits: LoopDarkLimits): Promise<void> {
  if (slice.phase === "verify") {
    await this.verify(slice);
    slice.phase = "publish";
    this.h.save();
  }
  if (slice.phase === "publish") {
    await this.review(slice);
    if ((await this.publishSlice(slice, limits)) === "merged") return;
  }
  if (slice.phase === "ci") {
    const ci = await this.ciStep(slice);
    if (ci !== "green") return;
    slice.phase = "merge";
    this.h.save();
  }
  // Reihenfolge (PM105-1): gemergt wird erst, wenn jeder Slice davor gemergt ist.
  if (slices.slice(0, slices.indexOf(slice)).every((s) => s.phase === "merged")) await this.merge(slice);
}

/**
 * Die offenen Slices einen Schritt. `patient`: bis alle gemergt sind (Ende des Laufs); sonst ein Takt —
 * ein offener Slice hält die späteren nicht auf (PM105-2: CI läuft parallel), nur ihren Merge.
 */
export async function tick(this: DarkRunApi, patient = false): Promise<void> {
  for (;;) {
    let moved = false;
    for (const slice of this.h.cursor.slices ?? []) {
      if (slice.phase === "merged") continue;
      const before = slice.phase;
      await step.call(this, slice);
      moved ||= slice.phase !== before;
    }
    if (!patient || openSlices(this.h.cursor.slices ?? []).length === 0) return;
    if (moved) continue;
    await sleep(this.h.ciPollMs);
    this.alive();
  }
}

/**
 * T105.2: Warten bei Dateiüberschneidung. Ein offener Slice, dessen Dateien der Lauf seit seinem Stand
 * wieder ändert, hält den nächsten Zug — bis er gemergt ist. Erkannt wird das am Diff seit dem Slice-Stand.
 */
async function watch(this: DarkRunApi): Promise<void> {
  const slices = this.h.cursor.slices ?? [];
  const held = slices.find((s) => s.id === this.h.cursor.hold);
  if (!held || held.phase === "merged") delete this.h.cursor.hold;
  const head = await this.out("verify", ["git", "rev-parse", "HEAD"]);
  const files = async (from: string, to: string) => (await this.run(["git", "diff", "--name-only", from, to])).stdout.split("\n").filter(Boolean);
  for (const slice of openSlices(slices)) {
    const since = await files(slice.head, head);
    if (since.length === 0) break;
    const own = new Set(await files(slice.from, slice.head));
    const shared = since.filter((f) => own.has(f));
    if (shared.length === 0) continue;
    if (this.h.cursor.hold !== slice.id) {
      this.h.cursor.hold = slice.id;
      this.h.save();
      const reason = `Slice ${slice.id} ist noch offen und ändert ${clip(shared.slice(0, 5).join(", "), 160)} — der nächste Zug wartet auf den Merge`;
      this.h.note("loop.info", `ralph-hub dark: ${reason}`, { source: "ralph-hub", epic: this.h.target, mode: "dark", detail: reason, slice: slice.id, files: shared.slice(0, 10) });
    }
    return;
  }
}

export async function holding(this: DarkRunApi): Promise<boolean> {
  if (!this.h.cursor.hold || this.done) return false;
  await this.guarded(async () => {
    await tick.call(this);
    await watch.call(this);
  });
  if (this.done) return true;
  return this.h.cursor.hold !== undefined;
}

/** Während und nach jedem Agenten-Zug: Gate je Aufgabe, neue Slices, offene Slices einen Schritt, Warten. */
export async function afterTurn(this: DarkRunApi): Promise<boolean> {
  for (;;) {
    const repairs = this.h.cursor.repairs ?? 0;
    const go = await this.guarded(async () => {
      this.checkMarker();
      this.blockOn(await taskGateProblem(this.gateEnv()));
      await cut.call(this);
      await tick.call(this);
      await watch.call(this);
    });
    if (!go) return false;
    // Eine Nacharbeit ist Arbeit des Agenten; nur eine neue Review (Reparatur ohne Zug) sieht der Takt gleich nach.
    if (this.pendingWork || (this.h.cursor.repairs ?? 0) === repairs) return true;
  }
}

/** Ab dem grünen Arbeitsstand bis zum letzten Merge; kehrt zurück, wenn der Lauf Arbeit braucht. */
export async function conclude(this: DarkRunApi): Promise<void> {
  for (;;) {
    const go = await this.guarded(async () => {
      this.checkMarker();
      await adoptLegacy.call(this);
      // Erst fertig, wenn jede Aufgabe erledigt gemeldet ist (ADR-0129).
      const open = this.h.tasksOpen();
      if (open) throw new Blocked("verify", open, "work");
      await cut.call(this, true);
      await tick.call(this, true);
      if (this.done) return;
      if ((this.h.cursor.slices ?? []).length === 0) throw new Blocked("verify", "Keine Commits auf dem Branch — nichts zu mergen", "work");
      await this.finishRun();
    });
    if (!go || this.pendingWork) return;
  }
}

/**
 * K7: Ein Lauf von vor EPIC-P105 (ein PR je Lauf, gespeicherte Phase review/publish/ci/merge) wird in
 * seinem letzten Schritt nicht neu begonnen — sein Stand ist der erste Slice, auf seinem Laufzweig.
 */
export async function adoptLegacy(this: DarkRunApi): Promise<void> {
  const c = this.h.cursor;
  const slice: Slice | null =
    c.phase === "review" || c.phase === "publish" || c.phase === "ci" || c.phase === "merge"
      ? {
          id: idOf(c.tasks ?? []),
          tasks: c.tasks ?? [],
          branch: this.branch,
          from: c.baseSha!,
          head: c.headSha!,
          phase: c.phase === "review" || c.phase === "publish" ? "publish" : c.phase,
          ...((await this.h.gate.check()).mergeAuthorized ? { authorized: true as const } : {}),
          ...(c.review && c.headSha ? { review: { ...c.review, head: c.headSha } } : {}),
          ...(c.pr ? { pr: c.pr } : {}),
          ...(c.since ? { since: c.since } : {}),
          ...(c.rerun ? { rerun: c.rerun } : {}),
          ...(c.trail ? { trail: true as const } : {}),
        }
      : null;
  if (!slice) return;
  c.slices = [slice];
  delete c.review;
  delete c.since;
  delete c.rerun;
  delete c.trail;
  c.phase = "work";
  this.h.save();
}

/** Das Gate, in dem der erste offene Slice steht — für „Stop“; ohne offenen Slice das Arbeits-Gate. */
export function currentGate(this: DarkRunApi): LoopDarkGateName {
  const slice = openSlices(this.h.cursor.slices ?? [])[0];
  return (slice && GATE_OF_SLICE[slice.phase]) || "verify";
}
