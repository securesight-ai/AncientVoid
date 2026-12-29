import { expect, it } from "vitest";
import { SwarmStart } from "@ancientvoid/contracts";
import { compileWorkflow, type Workflow } from "../../../src/features/swarm/domain/workflow.ts";

const base = { adapter: "pi", model: "local" };
const flow: Workflow = {
  base,
  phases: { work: { adapter: "claude", model: "" } },
  skills: { "write-tests": { adapter: "codex", model: "test" } },
  steps: [
    { phase: "work", skill: "write-tests", text: "Tests" },
    { phase: "plan", skill: "", text: "Bestand" },
    { phase: "work", skill: "", text: "Code" },
    { phase: "review", skill: "write-tests", text: "Prüfen", target: { ...base, model: "review" } },
  ],
};
it("Aufgabe vor Skill vor Phase vor Workflow, ohne Modellvererbung zwischen Harnesses", () => {
  const plan = compileWorkflow(flow);
  expect(plan.tasks.map(t => [t.adapter, t.model, t.dependsOn])).toEqual([
    ["pi", "local", []], ["codex", "test", ["T1"]], ["claude", null, ["T1"]], ["pi", "review", ["T2", "T3"]],
  ]);
  expect(plan.tasks[1]?.skill).toContain("write-tests");
  expect(SwarmStart.safeParse({ title: "Test", project: "/p", goal: "Test", frame: { adapters: ["pi", "claude", "codex"], coordinatorAdapter: null }, plan }).success).toBe(true);
});
