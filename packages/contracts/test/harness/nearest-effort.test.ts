import { describe, expect, it } from "vitest";
import { nearestEffort } from "../../src/harness/adapter.ts";

describe("nearestEffort — die Stufe, die einer gewünschten am nächsten kommt (ADR-0158 Nachtrag)", () => {
  it("bleibt, wo es geht; sonst die nächststärkere, sonst die nächstschwächere", () => {
    expect(nearestEffort(["off", "low", "medium", "xhigh"], "medium")).toBe("medium");
    expect(nearestEffort(["off", "low", "high", "xhigh"], "medium")).toBe("high");
    expect(nearestEffort(["off", "low", "medium", "xhigh"], "high")).toBe("xhigh");
    expect(nearestEffort(["off", "low"], "max")).toBe("low");
  });
  it("„aus“ heißt je nach Harness off oder none", () => {
    expect(nearestEffort(["off", "low"], "none")).toBe("off");
    expect(nearestEffort(["none", "xhigh"], "off")).toBe("none");
  });
  it("die Reihenfolge der Liste ist egal; ohne Stufen oder mit fremdem Namen gibt es keine", () => {
    expect(nearestEffort(["xhigh", "low"], "medium")).toBe("xhigh");
    expect(nearestEffort([], "low")).toBeNull();
    expect(nearestEffort(["low"], "ultra")).toBeNull();
  });
});
