import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { existsSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { waitFor } from "@ancientvoid/adapter-testkit";
import type { LoopDarkPrevious } from "@ancientvoid/contracts";
import { check, DarkWorld } from "./support/dark-world.ts";

/** EPIC-P91 T91.13/T91.15 (ADR-0133): Wiederaufnahme, Weiterführen und Neustart eines Laufs. */
let world: DarkWorld;
beforeEach(() => {
  world = new DarkWorld();
});
afterEach(() => rmSync(world.root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));

const BRANCH = "ralph/EPIC-X";
/** ADR-0141: der Worktree des Branches liegt neben dem Projekt (State-Verzeichnis `.ralph` ist im Projekt). */
const worktree = () => join(dirname(world.dir), ".project-ralph", "dark", "worktrees", "ralph_EPIC-X");
const turns = () => world.agentRuns().split("\n").filter((l) => l.startsWith("work ")).length;
/** Was der Hub bei der Zulassung über den letzten Lauf sagt. */
const previous = (): LoopDarkPrevious => {
  const outcome = world.outcomes.at(-1)!;
  return { ...world.branches.at(-1)!, merged: outcome.result === "merged", ...(outcome.result === "blocked" ? { gate: outcome.gate, reason: outcome.reason } : {}) };
};
const ends = (run: { payloads: (k: string) => Array<Record<string, unknown>> }, count: number) =>
  waitFor(() => run.payloads("loop.notify").filter((p) => p.mode === "dark").length >= count, 15_000).then(() => run.payloads("loop.notify").filter((p) => p.mode === "dark")[count - 1]!);

describe("AC-P91-12: „Weiter“ an einem blockierten Lauf", () => {
  it.each(["blocked", "dirty", "merge"])("nach %s geht es auf demselben Branch weiter bis zum Merge", async (work) => {
    world.behave({ work });
    const run = await world.start();
    expect(await ends(run, 1)).toMatchObject({ status: "blocked" });
    world.previous = previous();
    world.behave({});
    // „dirty“: das Unfertige liegt noch im Worktree des Laufs und gehört zu ihm; der Projekt-Checkout bleibt sauber.
    if (work === "dirty") expect(world.git(worktree(), "status", "--porcelain")).toContain("uncommitted.txt");
    expect(world.git(world.dir, "status", "--porcelain")).toBe("");
    expect(await run.connector.control(run.handle, { kind: "resume" }, run.ctx)).toMatchObject({ ok: true });
    expect(await ends(run, 2)).toMatchObject({ status: "merged" });
    expect(world.gateLog.filter((l) => l.startsWith("admit"))).toHaveLength(2);
    expect(world.branches.at(-1)).toMatchObject({ branch: BRANCH, baseSha: world.baseSha });
    expect(run.payloads("loop.recovered")).toEqual([expect.objectContaining({ what: "hold" }), expect.objectContaining({ all: true })]);
    expect(run.payloads("loop.command").at(-1)).toMatchObject({ command: "resume", paused: false });
    expect(world.ghCalls("pr create")).toHaveLength(1);
    expect(existsSync(join(worktree(), ".git"))).toBe(false);
  });

  it("ein Lauf mit rotem CI behält PR und Commits", async () => {
    world.setGh({ checks: [check("FAILURE")] });
    const run = await world.start();
    expect(await ends(run, 1)).toMatchObject({ status: "blocked", gate: "ci" });
    world.previous = previous();
    world.setGh({ checks: [check("SUCCESS")] });
    await run.connector.control(run.handle, { kind: "resume" }, run.ctx);
    expect(await ends(run, 2)).toMatchObject({ status: "merged", prUrl: "https://github.test/o/r/pull/1" });
    expect(world.ghCalls("pr create")).toHaveLength(1);
    expect(world.git(world.origin, "rev-list", "--count", `${world.baseSha}..main`)).toBe("2");
  });

  it("lehnt der Hub ab, bleibt der Lauf angehalten", async () => {
    world.behave({ work: "blocked" });
    const run = await world.start();
    await ends(run, 1);
    world.off = "Not-Aus: Dark Factory ist aus";
    expect(await run.connector.control(run.handle, { kind: "resume" }, run.ctx)).toMatchObject({ ok: false, detail: expect.stringContaining("Not-Aus") });
    expect(turns()).toBe(1);
    expect(world.outcomes).toHaveLength(1);
  });

  it("auch nach einem Hub-Neustart nimmt der blockierte Lauf „Weiter“ an", async () => {
    world.behave({ work: "blocked" });
    const first = await world.start();
    await ends(first, 1);
    first.abort.abort();
    const cursor = first.cursors.at(-1)!;
    expect(world.connector().resumesAfterRestart!({ project: world.dir, mode: "dark", options: {} }, cursor)).toBe(true);
    world.previous = previous();
    world.behave({});
    const second = await world.start({ resume: cursor });
    await new Promise((r) => setTimeout(r, 300));
    expect(turns()).toBe(1);
    // Das Ergebnis war schon gemeldet.
    expect(second.payloads("loop.notify")).toEqual([]);
    expect(await second.connector.control(second.handle, { kind: "resume" }, second.ctx)).toMatchObject({ ok: true });
    await waitFor(() => second.payloads("loop.notify").some((p) => p.status === "merged"), 15_000);
  });
});

describe("AC-P91-12: neuer Lauf am selben Ziel", () => {
  const blockedFirst = async () => {
    world.setGh({ checks: [check("FAILURE")] });
    const first = await world.start();
    await ends(first, 1);
    world.previous = previous();
    world.setGh({ checks: [check("SUCCESS")] });
  };

  it("führt den Branch des früheren Laufs weiter (Vorgabe)", async () => {
    await blockedFirst();
    // ADR-0141: der angehaltene Lauf lässt seinen Worktree stehen; die neue Session führt genau dort weiter.
    expect(world.git(worktree(), "rev-parse", "--abbrev-ref", "HEAD")).toBe(BRANCH);
    expect(world.git(world.dir, "rev-parse", "--abbrev-ref", "HEAD")).toBe("main");
    const second = await world.start({ sessionId: "zweiter" });
    expect(await second.end()).toMatchObject({ status: "merged" });
    expect((second.cursors.at(-1)!.dark as { workDir: string }).workDir).toBe(worktree());
    expect(existsSync(join(worktree(), ".git"))).toBe(false);
    expect(second.payloads("loop.progress").find((p) => p.gate)).toMatchObject({ gate: { detail: expect.stringContaining("weitergeführt") } });
    expect(world.prompts.findLast((p) => p.includes("Nacharbeit"))).toContain("CI rot: verify");
    expect(world.gh().prs).toHaveLength(1);
    expect(world.git(world.origin, "rev-list", "--count", `${world.baseSha}..main`)).toBe("2");
  });

  it("der Auftrag des früheren Laufs gilt weiter, auch ohne ihn neu zu tippen", async () => {
    world.defineBug();
    world.setGh({ checks: [check("FAILURE")] });
    const first = await world.start({ goal: "Baue den Export", options: { target: "BUG-0008" } });
    await ends(first, 1);
    world.previous = previous();
    world.setGh({ checks: [check("SUCCESS")] });
    const second = await world.start({ sessionId: "zweiter", options: { target: "BUG-0008" } });
    expect(await second.end()).toMatchObject({ status: "merged" });
    expect(world.branches.at(-1)).toMatchObject({ branch: "ralph/BUG-0008", requirement: expect.stringContaining("Baue den Export"), criteria: [{ id: "AC-1" }, { id: "REQ" }] });
    expect(world.prompts.at(-1)).toContain("Baue den Export");
  });

  it("„neu beginnen“ lässt den alten Branch stehen und nimmt den nächsten Namen", async () => {
    await blockedFirst();
    const second = await world.start({ sessionId: "zweiter", options: { existing: "fresh" } });
    expect(await second.end()).toMatchObject({ status: "merged" });
    expect(world.gh().prs).toHaveLength(2);
    expect(world.remoteHead(`${BRANCH}-2/T1.1`)).toBe(world.remoteHead("main"));
    expect(world.git(world.origin, "rev-list", "--count", `${world.baseSha}..main`)).toBe("1");
    expect(world.git(world.dir, "branch", "--list", BRANCH)).toContain(BRANCH);
  });

  it("einen Branch ohne Dark-Lauf rührt nur „neu beginnen“ nicht an", async () => {
    world.git(world.dir, "branch", BRANCH);
    const first = await world.start();
    expect(await first.end()).toMatchObject({ status: "blocked", reason: expect.stringContaining("neu beginnen") });
    expect(turns()).toBe(0);
    const second = await world.start({ sessionId: "zweiter", options: { existing: "fresh" } });
    expect(await second.end()).toMatchObject({ status: "merged" });
    expect(world.git(world.dir, "rev-parse", BRANCH)).toBe(world.baseSha);
  });
});

describe("AC-P91-10: goal-gate übersteht den Neustart (BUG-0298)", () => {
  const spec = () => ({ project: world.dir, options: {} });

  it("offener Lauf wartet nach dem Neustart auf dieselbe Review; es startet keine zweite", async () => {
    world.behave({ review: "silent" });
    const first = await world.start({ mode: "goal-gate" });
    await waitFor(() => world.reviewSpecs.length === 1, 12_000);
    await waitFor(() => first.cursors.at(-1)?.review !== undefined, 5_000);
    first.abort.abort();
    const cursor = first.cursors.at(-1)!;
    expect(cursor).toMatchObject({ open: true });
    expect(world.connector().resumesAfterRestart!(spec(), cursor)).toBe(true);
    const second = await world.start({ mode: "goal-gate", resume: cursor });
    await new Promise((r) => setTimeout(r, 600));
    expect(world.reviewSpecs).toHaveLength(1);
    await second.connector.stop(second.handle, second.ctx);
  });

  it("beendeter Lauf bleibt beendet: kein Wiederanlauf, kein Zug, keine zweite Meldung", async () => {
    const first = await world.start({ mode: "goal-gate" });
    await waitFor(() => first.cursors.at(-1)?.open === false, 12_000);
    const cursor = first.cursors.at(-1)!;
    expect(world.connector().resumesAfterRestart!(spec(), cursor)).toBe(false);
    const second = await world.start({ mode: "goal-gate", resume: cursor });
    await new Promise((r) => setTimeout(r, 300));
    expect(second.ctx.spawned).toEqual([]);
    expect(second.payloads("loop.notify")).toEqual([]);
  });
});
