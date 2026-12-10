import { describe, expect, it } from "vitest";
import {
  FABRIC_SCHEMA_VERSION,
  LoopShadowNote,
  LoopVerdictNote,
  ProjectSpec,
  ShadowFinalizeResult,
} from "@ancientvoid/contracts";
import {
  defaultAutomatedQualificationProfile,
  evaluateQualification,
  evaluateShadowParity,
  finalizeShadow,
  migrateLegacyDarkMerge,
  shadowAllowsMerge,
} from "../../../../../apps/hub/src/features/fabric/domain/shadow.ts";

const sha = (n = 1) => n.toString(16).padStart(40, "0");
const at = "2026-12-02T03:00:00.000Z";

describe("EPIC-P96 T96.9: Legacy darkFactory.merge Migration (Q21)", () => {
  it("explizites promotion schlägt merge; merge:false → shadowed; default auto", () => {
    expect(migrateLegacyDarkMerge({ promotion: "ask", merge: true })).toBe("ask");
    expect(migrateLegacyDarkMerge({ merge: false })).toBe("shadowed");
    expect(migrateLegacyDarkMerge({ merge: true })).toBe("auto");
    expect(migrateLegacyDarkMerge({})).toBe("auto");
  });

  it("shadowAllowsMerge: nur auto", () => {
    expect(shadowAllowsMerge("auto")).toBe(true);
    expect(shadowAllowsMerge("shadowed")).toBe(false);
    expect(shadowAllowsMerge("ask")).toBe(false);
  });
});

describe("EPIC-P96 T96.9: Parität und Watch", () => {
  it("trennt Merge- und Block-Übereinstimmung; unknown/reverts separat", () => {
    const report = evaluateShadowParity({
      projectId: "project-shadow",
      at,
      pairs: [
        { id: "p1", candidate: "merge", reference: "merge", reverted: false },
        { id: "p2", candidate: "block", reference: "block", reverted: false },
        { id: "p3", candidate: "merge", reference: "block", reverted: false },
        { id: "p4", candidate: "unknown", reference: "merge", reverted: false },
        { id: "p5", candidate: "merge", reference: "merge", reverted: true },
      ],
    });
    expect(report.mergeAgreement).toBe(false);
    expect(report.blockAgreement).toBe(false);
    expect(report.unknownIds).toEqual(["p4"]);
    expect(report.invalidatedIds).toEqual(["p5"]);
  });
});

describe("EPIC-P96 T96.9: Automatisierte Qualifikation ohne Human-Shadow (AC-P96-9)", () => {
  it("automated besteht mit allen Pflicht-Kategorien — kein Human nötig", () => {
    const profile = defaultAutomatedQualificationProfile();
    const fixtures = profile.requiredCategories.map((category) => ({
      id: `fix-${category}`,
      category,
      passed: true,
      detail: "ok",
    }));
    const v = evaluateQualification({ profile, fixtures });
    expect(v.ok).toBe(true);
    expect(v.requiresHumanShadow).toBe(false);
    expect(v.missingCategories).toEqual([]);
  });

  it("human-shadow ohne Beleg scheitert; automated nie", () => {
    const human = evaluateQualification({
      profile: {
        schemaVersion: FABRIC_SCHEMA_VERSION,
        id: "qual-human",
        mode: "human-shadow",
        requiredCategories: ["representative"],
      },
      fixtures: [],
      humanShadowPresent: false,
    });
    expect(human.ok).toBe(false);
    expect(human.requiresHumanShadow).toBe(true);

    const auto = evaluateQualification({
      profile: defaultAutomatedQualificationProfile(),
      fixtures: defaultAutomatedQualificationProfile().requiredCategories.map((category) => ({
        id: category,
        category,
        passed: true,
        detail: "",
      })),
    });
    expect(auto.ok).toBe(true);
    expect(auto.requiresHumanShadow).toBe(false);
  });
});

describe("EPIC-P96 T96.9: finalizeShadow — nie Merge (Q20)", () => {
  it("Status shadowed, merged:false, loop.verdict/loop.shadow gültig", () => {
    const result = finalizeShadow({
      projectId: "project-shadow",
      promotion: "shadowed",
      candidateSha: sha(2),
      prUrl: "https://github.test/o/r/pull/9",
      decision: "merge",
      pairs: [{ id: "p1", candidate: "merge", reference: "merge", reverted: false }],
      watchMinutes: 0,
      qualification: {
        mode: "automated",
        fixtures: defaultAutomatedQualificationProfile().requiredCategories.map((category) => ({
          id: category,
          category,
          passed: true,
          detail: "",
        })),
      },
      satisfied: ["REQ-A-001"],
      at,
    });
    expect(result.status).toBe("shadowed");
    expect(result.merged).toBe(false);
    expect(result.verdict.kind).toBe("loop.verdict");
    expect(result.shadow.kind).toBe("loop.shadow");
    expect(result.qualification?.ok).toBe(true);
    expect(LoopVerdictNote.parse(result.verdict).promotion).toBe("shadowed");
    expect(LoopShadowNote.parse(result.shadow).watchComplete).toBe(true);
    expect(ShadowFinalizeResult.parse(result).merged).toBe(false);
  });

  it("promotion≠shadowed wirft; ProjectSpec qualification default automated", () => {
    expect(() =>
      finalizeShadow({
        projectId: "project-shadow",
        promotion: "auto",
        at,
      }),
    ).toThrow(/shadowed/);

    const spec = ProjectSpec.parse({
      schemaVersion: FABRIC_SCHEMA_VERSION,
      id: "project-shadow",
      rootIntent: "Shadow demo",
      requirements: ["REQ-A-001"],
      target: { repo: "/tmp/x", baseSha: sha(1), targetRef: "main" },
      budget: {
        maxActiveAgents: 1,
        maxRepairAttempts: 1,
        maxReplans: 1,
        maxRuntimeMinutes: 30,
      },
      policyRef: "p",
      acceptanceProfile: "a",
      promotion: "shadowed",
    });
    expect(spec.qualification).toBe("automated");
  });
});
