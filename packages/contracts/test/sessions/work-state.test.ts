import { describe, expect, it } from "vitest";
import { WorkState, WORK_STATE_NOT_MEASURED } from "../../src/sessions/work-state.ts";

describe("WorkState (EPIC-P123 T123.2, ADR-0160)", () => {
  it("die noch nicht gemessene Lage erfüllt ihren eigenen Vertrag", () => {
    expect(WorkState.parse(WORK_STATE_NOT_MEASURED)).toEqual(WORK_STATE_NOT_MEASURED);
  });

  it("der Vertrag ist streng: ein Feld mehr oder ein unbekannter Grund ist kein Arbeitsstand", () => {
    expect(WorkState.safeParse({ ...WORK_STATE_NOT_MEASURED, dateien: [] }).success).toBe(false);
    expect(WorkState.safeParse({ ...WORK_STATE_NOT_MEASURED, reason: "fertig" }).success).toBe(false);
  });
});
