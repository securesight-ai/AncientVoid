import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { rmSync } from "node:fs";
import { DarkWorld } from "./support/dark-world.ts";

/**
 * EPIC-P96 T96.9 / AC-P96-9: Shadow-Promotion — Verdict/PR ja, Merge nie (Q20).
 */
let world: DarkWorld;
beforeEach(() => {
  world = new DarkWorld();
});
afterEach(() => rmSync(world.root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));

const merges = () => world.ghCalls("pr merge").filter((c) => !c.includes("--disable-auto"));

describe("EPIC-P96 T96.9: Shadow-Modus", () => {
  it("promotion shadowed: PR + loop.verdict/loop.shadow, kein gh pr merge", async () => {
    world.limits = { ...world.limits, promotion: "shadowed" };
    const run = await world.start();
    expect(await run.end()).toMatchObject({ status: "shadowed", level: "1" });
    expect(world.outcomes).toEqual([
      expect.objectContaining({ result: "shadowed", prUrl: "https://github.test/o/r/pull/1" }),
    ]);
    expect(world.ghCalls("pr create")).toHaveLength(1);
    expect(merges()).toEqual([]);
    expect(world.gateLog).toEqual(["admit EPIC-X"]);
    expect(world.authorized).toBe(false);
    expect(run.payloads("loop.verdict")).toEqual([
      expect.objectContaining({ kind: "loop.verdict", promotion: "shadowed", decision: "merge" }),
    ]);
    expect(run.payloads("loop.shadow")).toEqual([
      expect.objectContaining({ kind: "loop.shadow", promotion: "shadowed", watchComplete: true }),
    ]);
    expect(world.remoteHead("main")).toBe(world.baseSha);
  });
});
