/**
 * EPIC-P101 T101.34 / D8 — Composition startet und stoppt in Reihenfolge.
 * Kein echter Hub: Fakes für startAll/stopAll + lautes disabled-Null.
 */
import { describe, expect, it } from "vitest";
import { unavailable } from "../src/composition/disabled/unavailable.ts";
import { startAll, stopAll, type Startable, type Stoppable } from "../src/composition/lifecycle.ts";

function fake(name: string, log: string[]): Startable & Stoppable {
  return {
    name,
    start: () => {
      log.push(`start:${name}`);
    },
    stop: () => {
      log.push(`stop:${name}`);
    },
  };
}

describe("composition lifecycle (D8)", () => {
  it("startAll vorwärts, stopAll rückwärts", async () => {
    const log: string[] = [];
    const items = [fake("legacy", log), fake("vault", log), fake("announce", log)];
    await startAll(items);
    await stopAll(items);
    expect(log).toEqual([
      "start:legacy",
      "start:vault",
      "start:announce",
      "stop:announce",
      "stop:vault",
      "stop:legacy",
    ]);
  });

  it("asymmetrische Shutdown-Liste: stopAll kehrt die übergebene Reihenfolge um", async () => {
    const log: string[] = [];
    // Wie legacy.ts: Array endet mit dem, was zuerst stoppen soll.
    const shutdown: Stoppable[] = [
      fake("pidLock", log),
      fake("db", log),
      fake("transcriptRefresh", log),
    ];
    await stopAll(shutdown);
    expect(log).toEqual(["stop:transcriptRefresh", "stop:db", "stop:pidLock"]);
  });
});

describe("composition/disabled (D9)", () => {
  it("unavailable meldet laut nicht eingerichtet", () => {
    expect(() => unavailable("gatekeeper")).toThrow(/nicht eingerichtet/);
  });
});
