import { describe, expect, it } from "vitest";
import { DEFAULT_BREAKPOINTS, DesignPlan } from "@ancientvoid/contracts";
import { WIDTH_MAX, WIDTH_MIN, clampWidth, defaultVariant, fidelitiesOf, fitScale, oriented, screenFile, variantsOf } from "../../src/features/mockups/mockups-model.ts";

const plan = DesignPlan.parse({
  schema: 1,
  id: "satz",
  title: "T",
  created: "2026-12-05T10:00:00.000Z",
  brief: { goal: "g" },
  screens: [{ id: "s", title: "S", files: [{ fidelity: "lo", path: "a.lo.html" }, { fidelity: "hi", path: "a.hi.html" }, { fidelity: "lo", variant: "b", path: "b.lo.html" }] }],
});
const screen = plan.screens[0]!;

describe("Entwürfe-Modell (EPIC-P99 T99.4)", () => {
  it("Gerät hoch/quer tauscht Breite und Höhe, auch bei Tablet-quer-Vorgabe", () => {
    const phone = DEFAULT_BREAKPOINTS.find((b) => b.name === "phone")!;
    expect(oriented(phone, false)).toEqual({ name: "phone", width: 390, height: 844 });
    expect(oriented(phone, true)).toEqual({ name: "phone", width: 844, height: 390 });
    const land = DEFAULT_BREAKPOINTS.find((b) => b.name === "tablet-land")!;
    expect(oriented(land, false)).toMatchObject({ width: 820, height: 1180 });
  });

  it("fitScale vergrößert nie und fällt nie unter 10 %", () => {
    expect(fitScale(390, 1000)).toBe(1);
    expect(fitScale(1440, 720)).toBe(0.5);
    expect(fitScale(1440, 10)).toBe(0.1);
    expect(fitScale(390, 0)).toBe(1);
  });

  it("clampWidth hält den Regler im Bereich und behandelt Müll", () => {
    expect(clampWidth(10)).toBe(WIDTH_MIN);
    expect(clampWidth(99999)).toBe(WIDTH_MAX);
    expect(clampWidth(Number.NaN)).toBe(WIDTH_MIN);
    expect(clampWidth(389.6)).toBe(390);
  });

  it("wählt Dateien: gewünschte Fassung, sonst lo, sonst irgendeine", () => {
    expect(screenFile(screen, "a", "hi")?.path).toBe("a.hi.html");
    expect(screenFile(screen, "b", "hi")?.path).toBe("b.lo.html");
    expect(screenFile(screen, "x", "lo")).toBeNull();
    expect(variantsOf(screen)).toEqual(["a", "b"]);
    expect(fidelitiesOf(screen, "a")).toEqual(["hi", "lo"]);
  });

  it("Entscheidung bestimmt die Start-Variante", () => {
    expect(defaultVariant(plan, screen)).toBe("a");
    const decided = DesignPlan.parse({ ...plan, decision: { variants: { s: "b" }, decidedAt: "2026-12-06T10:00:00.000Z" } });
    expect(defaultVariant(decided, decided.screens[0]!)).toBe("b");
  });
});
