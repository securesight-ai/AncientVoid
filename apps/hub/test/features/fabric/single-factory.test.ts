import { describe, expect, it } from "vitest";
import {
  buildSingleFactoryPlan,
  toFabricId,
  toReqId,
} from "../../../src/features/fabric/domain/single-factory.ts";

const sha = (n = 1) => n.toString(16).padStart(40, "0");

describe("EPIC-P96 T96.2b: Single-Factory-Adapter (ADR-0143)", () => {
  it("toFabricId/toReqId: Dark-Ziele und Kriterien werden schema-tauglich", () => {
    expect(toFabricId("EPIC-P96", "project")).toBe("project-epic-p96");
    expect(toFabricId("T96.2b", "factory")).toBe("factory-t96-2b");
    expect(toReqId("REQ-AUTH-001")).toBe("REQ-AUTH-001");
    expect(toReqId("REQ")).toBe("REQ-ROOT-001");
    expect(toReqId("T96.2b")).toBe("REQ-T96-2B");
  });

  it("buildSingleFactoryPlan: Dark-Feature wird Ein-Knoten-Plan ohne Abhängigkeiten", () => {
    const plan = buildSingleFactoryPlan({
      project: "/srv/repos/AncientVoid-dark",
      target: "EPIC-P96",
      baseSha: sha(1),
      requirement: "Single Factory für Feature-Läufe ohne Regression.",
      criteria: [
        { id: "T96.2b", text: "Adapter mappt Dark auf Ein-Knoten-Plan" },
        { id: "AC-P96-1", text: "Autonomie Single Factory" },
        { id: "NFR-BUDGET-1", text: "Budget-Deckel" },
        { id: "REQ", text: "Das Ergebnis erfüllt den Auftrag vollständig." },
      ],
      limits: {
        maxRepairs: 3,
        ciTimeoutMs: 60_000,
        reviewTimeoutMs: 120_000,
        requiredChecks: ["verify"],
        baseBranch: "main",
      },
    });

    expect(plan.planRevision).toBe(1);
    expect(plan.project.id).toBe("project-epic-p96");
    expect(plan.project.promotion).toBe("auto");
    expect(plan.project.provenanceProfile).toBe("best-effort");
    expect(plan.project.requirements).toEqual(["REQ-T96-2B", "REQ-ROOT-001"]);
    expect(plan.project.acceptanceCriteria).toEqual(["AC-P96-1"]);
    expect(plan.project.nfrs).toEqual(["NFR-BUDGET-1"]);
    expect(plan.project.target).toMatchObject({
      repo: "/srv/repos/AncientVoid-dark",
      baseSha: sha(1),
      targetRef: "main",
    });

    expect(plan.factory.id).toBe("factory-epic-p96");
    expect(plan.factory.blueprint).toBe("general-purpose");
    expect(plan.factory.dependencies).toEqual([]);
    expect(plan.factory.budget.maxActiveAgents).toBe(1);
    expect(plan.factory.budget.maxReplans).toBe(0);
    expect(plan.factory.verification.required).toEqual(["verify"]);

    expect(plan.task.id).toBe("task-epic-p96");
    expect(plan.task.factoryId).toBe(plan.factory.id);
    expect(plan.task.projectId).toBe(plan.project.id);
    expect(plan.task.dependsOn).toEqual([]);
    expect(plan.task.planRevision).toBe(1);
  });

  it("buildSingleFactoryPlan: ohne Kriterien bleibt genau eine synthetische REQ", () => {
    const plan = buildSingleFactoryPlan({
      project: "/tmp/demo",
      target: "BUG-0123",
      baseSha: sha(2),
    });
    expect(plan.project.requirements).toEqual(["REQ-FEATURE-001"]);
    expect(plan.project.acceptanceCriteria).toEqual([]);
    expect(plan.factory.dependencies).toEqual([]);
    expect(plan.task.dependsOn).toEqual([]);
  });

  it("buildSingleFactoryPlan: ungültige Base-SHA failt laut", () => {
    expect(() =>
      buildSingleFactoryPlan({
        project: "/tmp/demo",
        target: "EPIC-X",
        baseSha: "deadbeef",
      }),
    ).toThrow(/Git-SHA|baseSha|Invalid/i);
  });
});
