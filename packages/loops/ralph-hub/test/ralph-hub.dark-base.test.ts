import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { rmSync } from "node:fs";
import { waitFor } from "@ancientvoid/adapter-testkit";
import { DarkWorld } from "./support/dark-world.ts";

/**
 * EPIC-P91 T91.18 (ADR-0133 Nachtrag): Ist die Basis weitergelaufen und passt der
 * Branch nicht mehr konfliktfrei hinein, holt der Lauf die Basis selbst in den
 * Branch — erkannt vor der Review am Merge-Probelauf, danach am PR. Gemergt wird
 * nie im Konflikt; Commits des Laufs auf der Basis bleiben „außerhalb des Connectors“.
 */
let world: DarkWorld;
beforeEach(() => {
  world = new DarkWorld();
  world.limits.maxRepairs = 2;
});
afterEach(() => rmSync(world.root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));

const turns = () => world.agentRuns().split("\n").filter((l) => l.startsWith("work ")).length;
const syncs = () => world.agentRuns().split("\n").filter((l) => l.startsWith("sync ")).length;
const merges = () => world.ghCalls("pr merge").filter((c) => !c.includes("--disable-auto"));
const repairs = (run: { payloads: (k: string) => Array<Record<string, unknown>> }) => run.payloads("loop.repair").map((p) => `${String(p.gate)}:${String(p.retry)}`);

describe("AC-P91-15: Basis weitergelaufen", () => {
  it("Konflikt mit der Basis vor der Review → der Agent holt sie in den Branch, die Review prüft nur die Änderungen des Laufs", async () => {
    world.behave({ work: "conflict" });
    const run = await world.start();
    expect(await run.end(20_000)).toMatchObject({ status: "merged" });
    expect(repairs(run)).toEqual(["verify:work"]);
    expect(turns()).toBe(2);
    expect(syncs()).toBe(1);
    // Der Sync-Zug kennt die Datei und den Weg; ein normaler Zug bekommt keine Merge-Anweisung.
    expect(world.prompts[1]).toContain("EPIC-X-beispiel.md");
    expect(world.prompts[1]).toContain("git merge origin/main");
    expect(world.prompts[0]).not.toContain("git merge origin/main");
    // Eine Review, ein PR, ein Merge; main trägt danach die Basis, den Merge und die Arbeit.
    expect(world.reviewSpecs).toHaveLength(1);
    expect(world.ghCalls("pr create")).toHaveLength(1);
    expect(merges()).toHaveLength(1);
    const head = world.remoteHead("main")!;
    // head → Zug 2 (zwei Commits) → Merge-Commit → zweiter Elternbeitrag ist die weitergelaufene Basis.
    const moved = world.git(world.origin, "rev-parse", "main~2^2");
    expect(moved).not.toBe(world.baseSha);
    expect(world.reviewSpecs[0]!.reviewRange).toBe(`${moved}...${head}`);
    const subjects = world.git(world.origin, "log", "--format=%s", "main").split("\n");
    expect(subjects).toContain("main");
    expect(subjects.some((s) => s.startsWith("Merge remote-tracking branch"))).toBe(true);
  });

  it.each([1, 2])("PR meldet den Konflikt ab der %i. Abfrage → Nacharbeit vor der Merge-Freigabe, derselbe PR wird gemergt", async (from) => {
    world.limits.maxRepairs = 1;
    world.setGh({ mergeableFrom: from });
    const run = await world.start();
    await waitFor(() => run.payloads("loop.repair").length > 0, 12_000);
    world.setGh({ mergeableFrom: 0 });
    expect(await run.end(20_000)).toMatchObject({ status: "merged" });
    expect(repairs(run)).toEqual(["merge:work"]);
    expect(syncs()).toBe(1);
    expect(turns()).toBe(2);
    expect(world.reviewSpecs).toHaveLength(2);
    expect(world.ghCalls("pr create")).toHaveLength(1);
    expect(merges()).toHaveLength(1);
    // Freigegeben wurde erst nach der Nacharbeit: kein Merge-Befehl vorher.
    expect(world.gateLog.filter((l) => l.startsWith("authorizeMerge"))).toEqual(["authorizeMerge nach 0 Merge-Aufrufen"]);
  });

  it("ohne Budget für Nacharbeit: angehalten mit benanntem Konflikt, kein Merge im Konflikt", async () => {
    world.limits.maxRepairs = 0;
    world.setGh({ mergeableFrom: 1 });
    const run = await world.start();
    expect(await run.end()).toMatchObject({ status: "blocked", gate: "merge", reason: expect.stringContaining("steht im Konflikt mit origin/main") });
    expect(repairs(run)).toEqual([]);
    expect(syncs()).toBe(0);
    expect(merges()).toEqual([]);
    expect(world.gh().prs[0]).toMatchObject({ state: "OPEN", autoMergeRequest: null });
    expect(run.payloads("loop.hold")).toHaveLength(1);
  });
});
