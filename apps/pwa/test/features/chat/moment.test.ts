import { describe, expect, it } from "vitest";
import { shownTime } from "../../../src/features/chat/presentation/moment.ts";

// Absichtlich ohne Zeitzone: die Fläche zeigt die Zeit des Lesenden, nicht eine Weltzeit.
const HEUTE = new Date(2026, 11, 29, 9, 0).getTime();

describe("Zeit an einer Chat-Nachricht", () => {
  it("zeigt am selben Tag nur die Uhrzeit", () => {
    expect(shownTime("2026-12-29T07:53:00", HEUTE)).toBe("07:53");
  });

  it("zeigt am anderen Tag das Datum dazu", () => {
    expect(shownTime("2026-12-24T18:05:00", HEUTE)).toBe("24.12.26 18:05");
  });

  it("zeigt im anderen Jahr das volle Jahr", () => {
    expect(shownTime("2025-06-01T12:00:00", HEUTE)).toBe("01.06.2025 12:00");
  });
});
