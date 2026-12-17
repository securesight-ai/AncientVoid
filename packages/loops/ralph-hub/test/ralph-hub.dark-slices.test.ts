import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { waitFor } from "@ancientvoid/adapter-testkit";
import { check, DarkWorld } from "./support/dark-world.ts";

/**
 * EPIC-P105 T105.2/T105.3/T105.6: ein Lauf liefert je Aufgabe einen eigenen, gestapelten Zweig und PR
 * (ADR-0129). Der Hub merged in Reihenfolge; ein Diff-Limit je Slice; die Review sieht nur den Slice.
 */
let world: DarkWorld;
beforeEach(() => {
  world = new DarkWorld();
});
afterEach(() => rmSync(world.root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));

const merges = () => world.ghCalls("pr merge").filter((c) => !c.includes("--disable-auto")).map((c) => Number(/pr merge (\d+)/.exec(c)![1]));
const turns = () => world.agentRuns().split("\n").filter((l) => l.startsWith("work ")).length;
const SLICE = ["ralph/EPIC-X/T1.1", "ralph/EPIC-X/T1.2", "ralph/EPIC-X/T1.3"];
const epic = (text: string) => {
  writeFileSync(join(world.dir, "epics", "EPIC-X-beispiel.md"), text);
  world.git(world.dir, "commit", "-qam", "epic");
  world.git(world.dir, "push", "-q", "origin", "main");
};
const threeTasks = () => {
  epic("# EPIC-X\n\n**Status:** freigegeben\n\n## Aufgaben\n\n- [ ] **T1.1** Erste\n- [ ] **T1.2** Zweite\n- [ ] **T1.3** Dritte\n\n## Akzeptanzkriterien\n\n- Erste tut etwas.\n- Zweite tut etwas.\n- Dritte tut etwas.\n");
  return world.git(world.dir, "rev-parse", "HEAD");
};
type Slice = { phase: string; pr?: { number: number } };
const slices = (run: { cursors: Array<Record<string, unknown>> }) => (run.cursors.findLast((c) => c.dark)?.dark as { slices?: Slice[] }).slices ?? [];

describe("AC-P105-2: Zweig und PR je Aufgabe, gestapelt, Merge in Reihenfolge", () => {
  it("drei Aufgaben ergeben drei gestapelte PRs; gemergt wird 1, 2, 3 — nicht aus der Reihe", async () => {
    const base = threeTasks();
    world.limits.ciTimeoutMs = 60_000;
    // Der erste PR bleibt in der CI stehen, der zweite und dritte sind längst grün.
    world.setGh({ checks: [check("SUCCESS")], checksByPr: { 1: [check(null)] } });
    world.behave({ work: "step" });
    const run = await world.start();
    await waitFor(() => slices(run)[2]?.phase === "merge", 12_000);
    expect(world.gh().prs.map((p) => p.head)).toEqual(SLICE);
    expect(world.ghCalls("pr create").map((c) => /--base (\S+)/.exec(c)![1])).toEqual(["main", SLICE[0], SLICE[1]]);
    // Grün allein merged nicht: Slice 2 und 3 warten auf Slice 1.
    expect(merges()).toEqual([]);
    expect(world.remoteHead("main")).toBe(base);
    world.setGh({ checksByPr: {} });
    expect(await run.end()).toMatchObject({ status: "merged", prUrl: "https://github.test/o/r/pull/3" });
    expect(merges()).toEqual([1, 2, 3]);
    // Gestapelte PRs werden vor dem Merge auf die Basis umgehängt (Merge-Commits, kein Squash über Slices).
    expect(world.ghCalls("pr edit")).toEqual(["pr edit 2 --base main", "pr edit 3 --base main"]);
    const [first, second, third] = world.gh().prs as [Pr, Pr, Pr];
    type Pr = (typeof world.gh) extends () => { prs: Array<infer P> } ? P : never;
    expect(world.remoteHead("main")).toBe(third.headRefOid);
    expect([first, second, third].map((p) => p.state)).toEqual(["MERGED", "MERGED", "MERGED"]);
    // T105.6: die Review je Slice sieht nur ihren Diff und die Kriterien ihrer Aufgabe.
    expect(world.reviewSpecs.map((s) => s.reviewRange)).toEqual([`${base}...${first.headRefOid}`, `${first.headRefOid}...${second.headRefOid}`, `${second.headRefOid}...${third.headRefOid}`]);
    const briefs = world.prompts.filter((p) => p.includes("Agent-Review"));
    expect(briefs).toHaveLength(3);
    for (const [i, brief] of briefs.entries()) {
      expect(brief).toContain(`- T1.${i + 1}:`);
      for (const other of [1, 2, 3].filter((n) => n !== i + 1)) expect(brief).not.toContain(`- T1.${other}:`);
    }
  });

  it("ändert der nächste Zug Dateien des offenen Slices, wartet der Lauf mit dem overnächsten Zug", async () => {
    threeTasks();
    world.limits.ciTimeoutMs = 60_000;
    world.setGh({ checks: [check(null)] });
    world.behave({ work: "step", shared: true });
    const run = await world.start();
    await waitFor(() => slices(run)[1]?.phase === "ci", 12_000);
    expect(turns()).toBe(2);
    // Slice 1 und 2 sind offen und ändern `src/change.txt` — der dritte Zug beginnt nicht.
    await waitFor(() => run.payloads("loop.info").some((p) => String(p.detail ?? p.reason ?? "").includes("src/change.txt")), 5_000);
    await new Promise((r) => setTimeout(r, 700));
    expect(turns()).toBe(2);
    expect(world.gh().prs).toHaveLength(2);
    world.setGh({ checks: [check("SUCCESS")] });
    expect(await run.end()).toMatchObject({ status: "merged" });
    expect(turns()).toBe(3);
    expect(merges()).toEqual([1, 2, 3]);
  });
});

describe("AC-P105-3: Diff-Limit je Slice", () => {
  it("60 000 Zeilen über drei Slices laufen durch", async () => {
    threeTasks();
    world.limits.maxDiffLines = 20_000;
    world.behave({ work: "step", lines: 20_000 });
    expect(await (await world.start()).end(20_000)).toMatchObject({ status: "merged" });
    expect(world.gh().prs.map((p) => p.state)).toEqual(["MERGED", "MERGED", "MERGED"]);
  });

  it("ein Slice über 20 000 Zeilen endet blocked, ohne PR", async () => {
    world.limits.maxDiffLines = 20_000;
    world.limits.maxRepairs = 0;
    world.behave({ work: "step", lines: 20_001 });
    const run = await world.start();
    expect(await run.end()).toMatchObject({ status: "blocked", gate: "verify", reason: expect.stringContaining("Diff zu groß: 20001") });
    expect(world.gh().prs).toHaveLength(0);
  });
});
