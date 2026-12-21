import { describe, expect, it } from "vitest";
import { evaluateLoad } from "./loadtest-result.mjs";

const session = (persisted, gaps = 0) => ({ persisted, gaps });

describe("K8-Urteil (BUG-0430)", () => {
  it("besteht, wenn jede Session ihr Soll erreicht und nichts fehlt", () => {
    expect(evaluateLoad([session(300), session(270)], { expected: 270, stored: 570, appended: 570 })).toEqual({ pass: true, reasons: [] });
  });

  it("nennt einen zu langsamen Lauf zu langsam, nicht verlustbehaftet — und bleibt rot", () => {
    const { pass, reasons } = evaluateLoad([session(268), session(267), session(290)], { expected: 270, stored: 825, appended: 825 });
    expect(pass).toBe(false);
    expect(reasons).toEqual(["too slow: 2 of 3 sessions below 270 events (least 267), no event lost"]);
  });

  it("meldet Lücken und fehlende Zeilen als Verlust, auch wenn das Soll erreicht ist", () => {
    const { pass, reasons } = evaluateLoad([session(300, 1), session(300)], { expected: 270, stored: 600, appended: 602 });
    expect(pass).toBe(false);
    expect(reasons).toEqual(["events lost: seq gaps in 1 of 2 sessions", "events lost: hub counted 602 appended, only 600 stored"]);
  });
});
