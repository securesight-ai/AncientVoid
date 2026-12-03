import { describe, expect, it } from "vitest";
import { formatUsd, hostLabel, todayKey } from "../../../src/features/overview/domain/format.ts";
import { matchesSession } from "../../../src/features/overview/domain/match.ts";

describe("overview domain format/match (T101.26)", () => {
  it("formatUsd", () => {
    expect(formatUsd(0)).toBe("$0");
    expect(formatUsd(0.0123)).toBe("$0.0123");
    expect(formatUsd(2.5)).toBe("$2.50");
  });

  it("hostLabel", () => {
    expect(hostLabel([{ hostId: "a", label: "Alpha" }], "a")).toBe("Alpha");
    expect(hostLabel([], "local", "hier")).toBe("hier");
    expect(hostLabel([], "other")).toBe("other");
  });

  it("todayKey is ISO date", () => {
    expect(todayKey(new Date("2026-12-03T12:00:00Z"))).toBe("2026-12-03");
  });

  it("matchesSession", () => {
    const s = { title: "Tokdeck", project: "/p", adapter: "claude", hostId: "local" };
    expect(matchesSession(s, "tok")).toBe(true);
    expect(matchesSession(s, "missing")).toBe(false);
  });
});
