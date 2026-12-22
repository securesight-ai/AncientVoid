import { describe, expect, it } from "vitest";
import { basicFeatures, refuseSpec, refuseSteer, validEffort } from "../../src/index.ts";

/** EPIC-P122 / ADR-0158: die Form der Effort-Stufe und wer sie überhaupt annimmt. */
describe("Effort-Stufe im Vertrag", () => {
  const an = basicFeatures({ modelChoice: "start", modelSwitch: true, effortChoice: true });
  const aus = basicFeatures({ modelChoice: "start", modelSwitch: true });

  it("validEffort: 1–16 Kleinbuchstaben", () => {
    for (const ok of ["low", "xhigh", "max"]) expect(validEffort(ok)).toBe(true);
    for (const bad of ["", "High", "x-high", "a".repeat(17), "low --model x"]) expect(validEffort(bad)).toBe(false);
  });

  it("refuseSpec: Stufe nur bei Adaptern mit effortChoice, und nur in gültiger Form", () => {
    expect(refuseSpec(an, "claude", { args: { effort: "high" } })).toBeNull();
    expect(refuseSpec(an, "claude", {})).toBeNull();
    expect(refuseSpec(aus, "x", { args: { effort: "high" } })).toMatch(/keine Effort-Stufe/);
    expect(refuseSpec(an, "claude", { args: { effort: "--model" } })).toMatch(/ungültig/);
  });

  it("refuseSteer configure: Stufe zählt als Änderung; null setzt zurück und braucht kein effortChoice", () => {
    expect(refuseSteer(an, "claude", { kind: "configure", effort: "max" })).toBeNull();
    expect(refuseSteer(an, "claude", { kind: "configure" })).toBe("Nichts zu ändern.");
    expect(refuseSteer(aus, "x", { kind: "configure", effort: "max" })).toMatch(/keine Effort-Stufe/);
    expect(refuseSteer(an, "claude", { kind: "configure", effort: "Max!" })).toMatch(/ungültig/);
    expect(refuseSteer(aus, "x", { kind: "configure", effort: null })).toBeNull();
  });
});
