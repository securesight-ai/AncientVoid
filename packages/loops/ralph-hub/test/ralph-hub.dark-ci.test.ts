import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { rmSync } from "node:fs";
import { waitFor } from "@ancientvoid/adapter-testkit";
import { check, DarkWorld } from "./support/dark-world.ts";

/** EPIC-P91 T91.3 (ADR-0129): Gate `ci` samt Not-Aus während der Wartezeit (Attrappen). */
let world: DarkWorld;
beforeEach(() => {
  world = new DarkWorld();
});
afterEach(() => rmSync(world.root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));

describe("AC-P91-2: Merge nur bei Grün — Gate ci", () => {
  it.each([
    ["Check fehlgeschlagen", [check("FAILURE")], /CI rot: verify/],
    ["anderer Check rot", [check("SUCCESS"), check("FAILURE", "lint")], /CI rot: lint/],
    ["Pflicht-Check übersprungen", [check("SKIPPED")], /übersprungen/],
    ["Check bleibt offen", [check(null)], /nicht grün nach/],
    ["Pflicht-Check fehlt", [check("SUCCESS", "docs")], /nicht grün nach.*verify/],
    ["unbekanntes Format", [{ __typename: "Etwas" }], /unbekanntes gh-Format/],
  ])("rot: CI — %s", async (_name, checks, reason) => {
    world.setGh({ checks });
    world.limits.ciTimeoutMs = 600;
    const run = await world.start();
    const end = await run.end();
    expect(end).toMatchObject({ status: "blocked", gate: "ci" });
    expect(String(end.reason)).toMatch(reason);
    expect(world.ghCalls("pr merge")).toEqual([]);
    expect(world.remoteHead("main")).toBe(world.baseSha);
  });

  it("vorübergehende gh-Fehler werden bis zum Zeitlimit wiederholt und laut gemeldet", async () => {
    world.setGh({ viewFailures: 2 });
    const run = await world.start();
    expect(await run.end()).toMatchObject({ status: "merged" });
    expect(run.payloads("loop.broken")).toHaveLength(1);
    expect(run.payloads("loop.recovered")).toHaveLength(1);
  });

  it("AC-P91-4: Not-Aus während der CI-Wartezeit stoppt den Merge", async () => {
    world.setGh({ checks: [check(null)] });
    const run = await world.start();
    await waitFor(() => world.ghCalls("pr view").length > 0, 12_000);
    world.off = "Not-Aus: Dark Factory ist aus";
    world.setGh({ checks: [check("SUCCESS")] });
    expect(await run.end()).toMatchObject({ status: "blocked", reason: expect.stringContaining("Not-Aus") });
    expect(world.ghCalls("pr merge")).toEqual([]);
  });
});
