import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { rmSync } from "node:fs";
import { waitFor } from "@ancientvoid/adapter-testkit";
import type { LoopDarkGate, LoopDarkTrail } from "@ancientvoid/contracts";
import { check, DarkWorld } from "./support/dark-world.ts";

/** EPIC-P91 T91.12 (ADR-0132): Dark-Läufe als Trail verknüpfen — sichtbar, aber nie ein Gate. */
let world: DarkWorld;
beforeEach(() => {
  world = new DarkWorld();
});
afterEach(() => rmSync(world.root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));

/** Tor mit Verknüpfung; jede Antwort wird einmal verbraucht, die letzte bleibt. */
function trailGate(...answers: Array<LoopDarkTrail | Error>) {
  const calls: Array<{ branch: string; prUrl: string; pushed: boolean; merges: number }> = [];
  const gate: LoopDarkGate = {
    ...world.gate(),
    linkTrail: async (publication) => {
      calls.push({ ...publication, pushed: world.remoteHead(publication.branch) !== null, merges: world.ghCalls("pr merge").length });
      const answer = answers.length > 1 ? answers.shift()! : answers[0]!;
      if (answer instanceof Error) throw answer;
      return answer;
    },
  };
  return { gate, calls };
}

describe("Trail zum Dark-Lauf", () => {
  it("nach dem veröffentlichten PR einmal verknüpft, vor dem Merge, im Verlauf sichtbar", async () => {
    const { gate, calls } = trailGate({ linked: true, detail: "Trail #7 angelegt" });
    const run = await world.start({ gate });
    expect(await run.end()).toMatchObject({ status: "merged" });
    expect(calls).toEqual([{ branch: "ralph/EPIC-X/T1.1", prUrl: expect.stringContaining("/pull/1"), pushed: true, merges: 0 }]);
    expect(run.payloads("loop.trail")).toEqual([expect.objectContaining({ linked: true, detail: "Trail #7 angelegt" })]);
  });

  it.each([
    ["nicht verbunden", { linked: false, detail: "Entire nicht verbunden: nicht angemeldet." }],
    ["wirft", new Error("kaputt")],
  ])("AC-P91-8: %s → laut übersprungen, zweiter Versuch vor dem Merge, Ergebnis unverändert", async (_name, answer) => {
    const { gate, calls } = trailGate(answer);
    const run = await world.start({ gate });
    expect(await run.end()).toMatchObject({ status: "merged" });
    expect(calls).toHaveLength(2);
    expect(calls.every((c) => c.merges === 0)).toBe(true);
    expect(run.payloads("loop.trail")).toEqual([expect.objectContaining({ linked: false }), expect.objectContaining({ linked: false })]);
  });

  it("K7: nach dem Neustart wird ein verknüpfter Branch nicht erneut verknüpft", async () => {
    world.setGh({ checks: [check(null)] });
    world.limits.ciTimeoutMs = 20_000;
    const { gate, calls } = trailGate({ linked: true, detail: "Trail #7 angelegt" });
    const first = await world.start({ gate });
    await waitFor(() => world.ghCalls("pr view").length > 0, 12_000);
    first.abort.abort();
    await new Promise((r) => setTimeout(r, 300));
    world.setGh({ checks: [check("SUCCESS")] });
    const second = await world.start({ gate, resume: first.cursors.at(-1) });
    expect(await second.end()).toMatchObject({ status: "merged" });
    expect(calls).toHaveLength(1);
  });
});
