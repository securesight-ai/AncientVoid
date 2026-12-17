import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { existsSync, rmSync } from "node:fs";
import { join } from "node:path";
import { waitFor } from "@ancientvoid/adapter-testkit";
import { evaluateChecks, parsePrList, parsePrView } from "../src/github.ts";
import { check, DarkWorld } from "./support/dark-world.ts";

/** EPIC-P91 T91.3 (ADR-0129): Wiederanlauf (K7), Stop und das Lesen fremder `gh`-Antworten (Attrappen). */
let world: DarkWorld;
beforeEach(() => {
  world = new DarkWorld();
});
afterEach(() => rmSync(world.root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));

const merges = () => world.ghCalls("pr merge").filter((c) => !c.includes("--disable-auto"));

describe("K7: ein Neustart erzeugt keinen zweiten PR", () => {
  // EPIC-P105: die Phase trägt der Slice. „publish“: Review läuft schon, der PR ist noch nicht gespeichert.
  it.each(["publish", "ci"])("Absturz bei gespeicherter Slice-Phase %s → derselbe PR wird übernommen", async (phase) => {
    world.setGh({ checks: [check(null)] });
    world.limits.ciTimeoutMs = 20_000;
    const first = await world.start();
    await waitFor(() => world.ghCalls("pr view").length > 0, 12_000);
    // Hub-Absturz: Signal weg, kein stop() — nichts wird als Ergebnis gebucht.
    first.abort.abort();
    await new Promise((r) => setTimeout(r, 300));
    expect(world.outcomes).toEqual([]);
    const slicesOf = (c: Record<string, unknown>) => (c.dark as { slices?: Array<{ phase: string; pr?: unknown; review?: unknown }> }).slices;
    const cursor = first.cursors.findLast((c) => slicesOf(c)?.[0]?.phase === phase && (phase !== "publish" || slicesOf(c)![0]!.review !== undefined))!;
    expect(cursor).toBeDefined();
    // Bei „publish“ fehlt im Cursor noch jede Spur des PR (Absturz vor dem Speichern).
    if (phase === "publish") expect(slicesOf(cursor)![0]!.pr).toBeUndefined();
    world.setGh({ checks: [check("SUCCESS")] });
    const turns = world.agentRuns();
    const second = await world.start({ resume: cursor });
    expect(await second.end()).toMatchObject({ status: "merged" });
    expect(world.ghCalls("pr create")).toHaveLength(1);
    expect(world.gh().prs).toHaveLength(1);
    expect(merges()).toHaveLength(1);
    expect(world.agentRuns()).toBe(turns);
    expect(world.gateLog.filter((l) => l.startsWith("admit"))).toHaveLength(1);
    expect(world.reviewSpecs).toHaveLength(1);
  });

  it("Wiederanlauf eines beendeten Laufs meldet nur das Ergebnis", async () => {
    const first = await world.start();
    await first.end();
    const before = world.ghCalls().length;
    const second = await world.start({ resume: first.cursors.at(-1) });
    await new Promise((r) => setTimeout(r, 300));
    expect(second.ctx.spawned).toEqual([]);
    expect(world.ghCalls().length).toBe(before);
    expect(world.outcomes).toHaveLength(1);
    expect((await second.connector.status(second.handle)).detail).toContain("gemergt");
  });

  it("stop() bucht den Lauf als blocked und gibt den Platz frei", async () => {
    world.setGh({ checks: [check(null)] });
    world.limits.ciTimeoutMs = 20_000;
    const run = await world.start();
    await waitFor(() => world.ghCalls("pr view").length > 0, 12_000);
    run.abort.abort(); // wie der SessionManager: erst das Signal, dann stop()
    await run.connector.stop(run.handle, run.ctx);
    expect(world.outcomes).toEqual([expect.objectContaining({ result: "blocked", gate: "ci", reason: "Session gestoppt" })]);
    expect(world.ghCalls("pr merge")).toEqual([]);
  });
});

describe("gh-Antworten", () => {
  const pr = { number: 1, url: "u", state: "OPEN", headRefOid: "a", autoMergeRequest: null, isCrossRepository: false, mergeable: "MERGEABLE", baseRefName: "main" };

  it("fremde Forks zählen nie, unbekannte Formen werfen", () => {
    expect(parsePrList(JSON.stringify([{ ...pr, isCrossRepository: true }]))).toEqual([]);
    expect(() => parsePrList("{}")).toThrow(/unbekanntes gh-Format/);
    expect(() => parsePrList(JSON.stringify([{ ...pr, state: "DRAFTISH" }]))).toThrow(/unbekanntes gh-Format/);
    expect(() => parsePrList(JSON.stringify([{ ...pr, mergeable: "DIRTY" }]))).toThrow(/unbekanntes gh-Format/);
    expect(() => parsePrView(JSON.stringify(pr))).toThrow(/statusCheckRollup/);
    expect(() => parsePrView("nix")).toThrow(/keine JSON-Antwort/);
  });

  it("grün nur mit jedem Pflicht-Check erfolgreich", () => {
    expect(evaluateChecks([{ name: "verify", result: "success" }], ["verify"])).toEqual({ state: "green" });
    expect(evaluateChecks([{ name: "verify", result: "success" }, { name: "x", result: "pending" }], ["verify"]).state).toBe("pending");
    expect(evaluateChecks([], []).state).toBe("red");
    expect(evaluateChecks([{ name: "verify", result: "success" }], []).state).toBe("red");
  });

  it("die Sperre liegt nach dem Lauf im Laufverzeichnis und nicht im Commit", async () => {
    const run = await world.start();
    await run.end();
    expect(existsSync(join(world.dir, ".ralph", "dark", "dark-session", "bin", "gh"))).toBe(true);
    expect(world.git(world.origin, "ls-tree", "-r", "--name-only", "main")).not.toContain(".ralph");
  });
});
