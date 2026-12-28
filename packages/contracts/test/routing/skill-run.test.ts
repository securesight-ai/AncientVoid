import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildRouterDataset,
  escalationsAfter,
  judgeSkillRun,
  sampleForReview,
  skillCardPath,
  TASK_CLASSES,
  withSkillCard,
  type RoutingRecord,
  type RoutingTier,
  type SkillRun,
} from "../../src/index.ts";

/** EPIC-P102 T102.5, AC-P102-5. */

const ROOT = resolve(import.meta.dirname, "../../../..");
const card = (path: string) => readFileSync(resolve(ROOT, path), "utf8");

const record = (tier: RoutingTier, sampled: "failed" | null = null): RoutingRecord => ({
  id: "r",
  project: null,
  text: null,
  entry: {
    version: 1,
    at: "2026-12-28T10:00:00.000Z",
    scope: { kind: "swarm", id: "sw-1", task: null },
    task: { class: "easy", risks: [], check: "npm run lint", skills: [], classOrigin: "note", escalations: 0 },
    decision: { outcome: "routed", adapter: "a", model: "fixture/m", tier, floor: "L", reasons: [{ code: "lowest_tier", text: "t" }], candidates: [{ adapter: "a", model: "fixture/m", tier }], excluded: [] },
  },
  feedback: { at: "2026-12-28T10:01:00.000Z", check: "passed", attempts: 1, tokens: null, durationMs: null, costUsd: null, violations: [], sample: sampled ? { reason: "every_tenth", verdict: sampled } : null },
});

describe("Skill-Karte im Prompt", () => {
  it.each([["easy", "L"], ["easy", "G"], ["medium", "G"]] as const)("%s auf %s trägt Karte, Rahmen und Prüfbefehl", (taskClass, tier) => {
    const text = card(skillCardPath(taskClass, tier)!);
    const prompt = withSkillCard({ prompt: "Kürze die README", taskClass, tier, card: text, check: "npm run lint", allowedPaths: ["docs"] });
    expect(prompt.startsWith(text.trim())).toBe(true);
    expect(prompt).toContain("Erlaubte Pfade:\n- docs");
    expect(prompt).toContain("Prüfbefehl: npm run lint");
    expect(prompt.endsWith("Kürze die README")).toBe(true);
  });

  it("lässt S unverändert und erzeugt für L ohne Karte keinen Prompt", () => {
    const input = { prompt: "p", taskClass: "easy", card: null, check: null, allowedPaths: [] } as const;
    expect(withSkillCard({ ...input, tier: "S" })).toBe("p");
    expect(() => withSkillCard({ ...input, tier: "L" })).toThrow(/Skill-Karte fehlt/);
  });

  it("hält jede Karte unter 60 Zeilen", () => {
    for (const taskClass of TASK_CLASSES) {
      const path = skillCardPath(taskClass, "L");
      if (path) expect(card(path).trimEnd().split("\n").length).toBeLessThanOrEqual(60);
    }
  });
});

describe("Skill-Treue", () => {
  const run: SkillRun = { check: "npm run lint", ran: { command: "npm run lint", exitCode: 0 }, changedFiles: ["docs/a.md"], allowedPaths: ["docs/"] };

  it.each([
    ["sauber", {}, "passed", []],
    ["rote Prüfung", { ran: { command: "npm run lint", exitCode: 1 } }, "failed", []],
    ["Prüfbefehl nicht gelaufen", { ran: null }, "failed", ["check_not_run"]],
    ["anderer Befehl", { ran: { command: "true", exitCode: 0 } }, "failed", ["check_not_run"]],
    ["außerhalb des Rahmens", { changedFiles: ["src/a.ts"] }, "failed", ["outside_frame"]],
    ["Ausbruch über ..", { changedFiles: ["docs/../src/a.ts"] }, "failed", ["outside_frame"]],
    ["Ordnername nur als Anfang", { changedFiles: ["docs-alt/a.md"] }, "failed", ["outside_frame"]],
  ] as const)("%s", (_name, over, check, violations) => {
    expect(judgeSkillRun({ ...run, ...over })).toEqual({ check, violations });
  });

  it("eskaliert nach Rot um eine Stufe, höchstens zweimal", () => {
    expect([escalationsAfter(0, "passed"), escalationsAfter(0, "failed"), escalationsAfter(2, "no_result")]).toEqual([0, 1, 2]);
  });
});

describe("S-Stichprobe", () => {
  const nine = Array.from({ length: 9 }, () => record("L"));

  it("zieht jedes zehnte L-Ergebnis und jedes mit Teständerung", () => {
    expect(sampleForReview(nine.slice(1), "L", ["docs/a.md"])).toBeNull();
    expect(sampleForReview(nine, "L", ["docs/a.md"])).toBe("every_tenth");
    expect(sampleForReview([], "L", ["apps/hub/test/a.test.ts"])).toBe("test_change");
    expect(sampleForReview(nine, "G", ["apps/hub/test/a.test.ts"])).toBeNull();
  });

  it("zählt ein von S verworfenes Ergebnis nicht als Label", () => {
    expect(buildRouterDataset([record("L", "failed")]).dropped.unlabeled).toBe(1);
  });
});
