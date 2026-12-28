import { appendFileSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  buildRouterDataset,
  routeTask,
  type RoutingEnvironment,
  type RoutingFeedback,
  type RoutingTask,
  type RoutingTaskText,
  type RoutingTier,
} from "@ancientvoid/contracts";
import { wireRouting } from "../../../src/composition/routing.ts";
import type { RoutingJournal } from "../../../src/features/routing/index.ts";

/** EPIC-P102 T102.4: Journal, Rückmeldung und Router-Datensatz (AC-P102-4, AC-P102-18). */

const ENVIRONMENT: RoutingEnvironment = {
  policy: {
    version: 1,
    thresholds: { quotaScarceAt: 0.7, quotaExhaustedAt: 0.95, quotaStaleAfterMin: 30 },
    providers: { "fixture-cloud": { parallelism: 4, tiers: { L: [], G: ["fixture/g"], S: ["fixture/s"] } } },
  },
  allowlist: { adapters: ["fixture-cloud"], models: ["fixture/g", "fixture/s"] },
  availability: { "fixture-cloud": { state: "free", reserve: 0.9, running: 0 } },
};

const task = (over: Partial<RoutingTask> = {}): RoutingTask => ({
  class: "medium",
  risks: [],
  check: "npm test",
  skills: ["write-tests"],
  classOrigin: "note",
  escalations: 0,
  ...over,
});

const feedback = (check: RoutingFeedback["check"]): RoutingFeedback => ({
  at: "2026-12-28T10:05:00.000Z",
  check,
  attempts: 1,
  tokens: 1200,
  durationMs: 3000,
  costUsd: null,
  violations: [],
  sample: null,
});

let dataDir: string;
beforeEach(() => {
  dataDir = mkdtempSync(join(tmpdir(), "av-routing-"));
});
afterEach(() => {
  rmSync(dataDir, { recursive: true, force: true });
});

function decide(journal: RoutingJournal, name: string, over: Partial<RoutingTask> = {}, text: RoutingTaskText | null = { value: name, author: "human" }): string {
  const asked = task(over);
  return journal.record({
    project: "fixture-project",
    entry: {
      version: 1,
      at: "2026-12-28T10:00:00.000Z",
      scope: { kind: "swarm", id: "sw-1", task: name },
      task: asked,
      decision: routeTask(asked, ENVIRONMENT),
    },
    text,
  });
}

const path = () => join(dataDir, "routing", "journal.jsonl");

describe("Routing-Journal", () => {
  it("stellt Entscheidung und letzte Rückmeldung aus der Datei wieder her (K7)", () => {
    const journal = wireRouting(dataDir);
    const id = decide(journal, "T1");
    expect(journal.feedback(id, feedback("failed"))).toBe(true);
    journal.feedback(id, feedback("passed"));

    const restored = wireRouting(dataDir);
    expect(restored.list()).toEqual(journal.list());
    expect(restored.list()[0]!.feedback!.check).toBe("passed");
    expect(restored.skippedLines).toBe(0);
  });

  it("schreibt zu einer unbekannten Entscheidung nichts", () => {
    const journal = wireRouting(dataDir);
    expect(journal.feedback("fehlt", feedback("passed"))).toBe(false);
    expect(wireRouting(dataDir).list()).toEqual([]);
  });

  it("verliert nach einer abgerissenen Zeile die nächste nicht", () => {
    decide(wireRouting(dataDir), "T1");
    appendFileSync(path(), '{"op":"decis');

    const journal = wireRouting(dataDir);
    decide(journal, "T2");
    const restored = wireRouting(dataDir);
    expect(restored.list().map((r) => r.entry.scope.task)).toEqual(["T1", "T2"]);
    expect(restored.skippedLines).toBe(1);
  });

  it("schreibt keine Geheimnisse aus dem Aufgabentext", () => {
    const secret = `ghp_${"a1B2".repeat(9)}`;
    decide(wireRouting(dataDir), "T1", {}, { value: `Token ${secret} drehen`, author: "human" });
    expect(readFileSync(path(), "utf8")).not.toContain(secret);
  });

  it("weist eine Zeile über 4 KiB ab, ohne sie zu schreiben (K5)", () => {
    const journal = wireRouting(dataDir);
    const long = "ü".repeat(500);
    const asked = task();
    const decision = routeTask(asked, ENVIRONMENT);
    const reasons = Array.from({ length: 30 }, () => ({ code: "policy_order" as const, text: "x".repeat(200) }));
    expect(() =>
      journal.record({
        project: null,
        entry: { version: 1, at: "2026-12-28T10:00:00.000Z", scope: { kind: "swarm", id: "sw-1", task: null }, task: asked, decision: { ...decision, reasons } },
        text: { value: long, author: "human" },
      }),
    ).toThrow(/K5/);
    expect(journal.list()).toEqual([]);
  });
});

describe("Router-Datensatz", () => {
  it("lässt Merkmale eines Koordinator-Plans weg und meldet die Zahl (AC-P102-4, AC-P102-18)", () => {
    const journal = wireRouting(dataDir);
    journal.feedback(decide(journal, "Plan-Text", { classOrigin: "coordinator" }, { value: "vom Koordinator", author: "coordinator" }), feedback("passed"));
    journal.feedback(decide(journal, "Vermerk"), feedback("passed"));

    const dataset = buildRouterDataset(journal.list());
    expect(dataset.examples).toHaveLength(1);
    expect(dataset.examples[0]!.features.text).toEqual({ value: "Vermerk", source: "human" });
    expect(JSON.stringify(dataset.examples)).not.toContain("Koordinator");
    expect(dataset.dropped).toEqual({ features: 5, withoutFeatures: 1, unlabeled: 0 });
  });

  it("behält von einem Koordinator-Text nur die Klasse aus dem Vermerk", () => {
    const journal = wireRouting(dataDir);
    journal.feedback(decide(journal, "T1", {}, { value: "Plan", author: "coordinator" }), feedback("passed"));
    const dataset = buildRouterDataset(journal.list());
    expect(dataset.examples[0]!.features).toEqual({ class: { value: "medium", source: "human" } });
    expect(dataset.dropped.features).toBe(4);
  });

  it("nimmt als Label die günstigste bestandene Stufe und die Merkmale der ersten Schätzung", () => {
    const journal = wireRouting(dataDir);
    journal.feedback(decide(journal, "T1"), feedback("failed"));
    journal.feedback(decide(journal, "T1", { escalations: 1 }), feedback("passed"));
    decide(journal, "läuft-noch");

    const dataset = buildRouterDataset(journal.list());
    expect(dataset.examples.map((e) => e.label)).toEqual<RoutingTier[]>(["S"]);
    expect(dataset.dropped.unlabeled).toBe(1);
  });
});
