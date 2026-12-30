import { describe, expect, it } from "vitest";
import { shownAgo, shownPeriod, shownTime } from "../../../src/features/chat/presentation/moment.ts";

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

describe("Zeit an einem Treffer der Suche", () => {
  it("nennt das Jahr, wenn es ein anderes ist", () => {
    expect(shownAgo("2026-12-24T18:05:00", HEUTE)).toBe("24. Dez.");
    expect(shownAgo("2025-12-24T18:05:00", HEUTE)).toBe("24. Dez. 2025");
  });

  it("zeigt den Zeitraum mit seinem letzten Tag, nicht mit dem Tag danach", () => {
    expect(shownPeriod(new Date(2026, 11, 28), new Date(2026, 11, 29), HEUTE)).toBe("Mo., 28. Dez.");
    expect(shownPeriod(new Date(2026, 11, 21), new Date(2026, 11, 28), HEUTE)).toBe("21.–27. Dez.");
    // Um den Strich setzt der Browser schmale Leerzeichen.
    expect(shownPeriod(new Date(2025, 11, 29), new Date(2026, 0, 5), HEUTE).replace(/\s/g, " ")).toBe("29. Dez. 2025 – 4. Jan. 2026");
  });
});
