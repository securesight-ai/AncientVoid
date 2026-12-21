import { describe, it, expect } from "vitest";
import type { PromptRecommendation, SkillOrAgent } from "@ancientvoid/contracts";
import { applyVerdict, catalogLines, parseVerdict } from "../../../src/features/prompts/domain/skill-verdict.ts";

const items: SkillOrAgent[] = [
  { kind: "skill", name: "write-tests", description: "Writes\ntests." },
  { kind: "agent", name: "reviewer", description: "Reviews.", layer: "base" },
];
const heuristic: PromptRecommendation = { mode: "create", kind: "skill", name: "new-skill", description: "", reason: "explicit", draft: null };

describe("skill verdict rules (T112.140)", () => {
  it("parseVerdict accepts the four actions only with a catalog name for use/update", () => {
    expect(parseVerdict('Sure: {"action":"use","name":" reviewer ","reason":"fits well"}', items)).toEqual({ action: "use", name: "reviewer", reason: "fits well" });
    expect(parseVerdict('{"action":"none"}', items)).toEqual({ action: "none" });
    expect(parseVerdict('{"action":"update","name":"invented"}', items)).toBeNull();
    expect(parseVerdict('{"action":"delete"}', items)).toBeNull();
    expect(parseVerdict("no json here", items)).toBeNull();
    expect(parseVerdict("{not json}", items)).toBeNull();
  });

  it("applyVerdict narrows, points at the catalog or leaves the heuristic alone", () => {
    expect(applyVerdict(null, heuristic, items)).toBe(heuristic);
    expect(applyVerdict({ action: "none" }, heuristic, items)).toBeNull();
    expect(applyVerdict({ action: "create" }, heuristic, items)).toBe(heuristic);
    expect(applyVerdict({ action: "use", name: "reviewer" }, null, items)).toEqual({
      mode: "match", kind: "agent", name: "reviewer", description: "Reviews.", reason: "Lokales Modell: passt", draft: null, layer: "base",
    });
    expect(applyVerdict({ action: "update", name: "write-tests" }, heuristic, items)).toMatchObject({ mode: "update", name: "write-tests", reason: "Lokales Modell: passt, braucht Anpassung" });
    // base entries are never updated
    expect(applyVerdict({ action: "update", name: "reviewer" }, null, items)).toMatchObject({ mode: "match" });
  });

  it("catalogLines flattens the first 80 entries", () => {
    expect(catalogLines(items)).toBe("- skill write-tests: Writes tests.\n- agent reviewer (base): Reviews.");
    expect(catalogLines(Array.from({ length: 90 }, (_, i) => ({ kind: "skill" as const, name: `s${i}`, description: "" }))).split("\n")).toHaveLength(80);
  });
});
