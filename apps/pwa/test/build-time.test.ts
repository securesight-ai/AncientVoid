import { describe, expect, it } from "vitest";
import { builtAtFor } from "../build-time.ts";

const now = new Date("2026-12-21T10:00:00Z");

describe("builtAtFor — reproduzierbarer Bauzeitpunkt (EPIC-P116 T116.4, AC-P116-4)", () => {
  it("sauberer Baum: Commit-Datum, unabhängig von der Wanduhr und der Zeitzone", () => {
    const a = builtAtFor({ commitDate: "2026-12-16T12:34:56+01:00", dirty: false, now });
    const b = builtAtFor({ commitDate: "2026-12-16T12:34:56+01:00", dirty: false, now: new Date("2030-01-01T00:00:00Z") });
    expect(a).toBe("2026-12-16T11:34:56.000Z");
    expect(b).toBe(a);
  });
  it("SOURCE_DATE_EPOCH gewinnt", () => {
    expect(builtAtFor({ sourceDateEpoch: "1765888000", commitDate: "2020-01-01T00:00:00Z", dirty: false, now })).toBe("2025-12-16T12:26:40.000Z");
  });
  it("schmutziger Baum oder kein Git: ehrlich die Wanduhr", () => {
    expect(builtAtFor({ commitDate: "2026-12-16T12:00:00Z", dirty: true, now })).toBe(now.toISOString());
    expect(builtAtFor({ commitDate: null, dirty: null, now })).toBe(now.toISOString());
  });
  it("kaputte Eingaben fallen auf die nächste Stufe zurück", () => {
    expect(builtAtFor({ sourceDateEpoch: "abc", commitDate: "kein Datum", dirty: false, now })).toBe(now.toISOString());
    expect(builtAtFor({ sourceDateEpoch: "-5", commitDate: "2026-12-16T12:00:00Z", dirty: false, now })).toBe("2026-12-16T12:00:00.000Z");
  });
});
