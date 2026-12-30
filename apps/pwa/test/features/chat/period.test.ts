import { describe, expect, it } from "vitest";
import { readPeriod } from "../../../src/features/chat/domain/period.ts";

// Mittwoch, 30. Dezember 2026, nachmittags — in der Zeitzone des Lesenden.
const JETZT = new Date(2026, 11, 30, 15, 20);
const tag = (at: Date): string => `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, "0")}-${String(at.getDate()).padStart(2, "0")}`;

/** „erster Tag … letzter Tag | was sonst noch gesucht wird“ */
function gelesen(text: string, now = JETZT): string {
  const { rest, period } = readPeriod(text, now);
  if (!period) return `– | ${rest}`;
  return `${tag(period.from)} … ${tag(new Date(period.to.getTime() - 1))} | ${rest}`;
}

describe("Zeitangaben in der Gesprächssuche", () => {
  it.each([
    ["heute", "2026-12-30 … 2026-12-30 | "],
    ["was hatte ich gestern zu Kerze gefragt", "2026-12-29 … 2026-12-29 | was hatte ich zu Kerze gefragt"],
    ["Vorgestern Abend Rezept", "2026-12-28 … 2026-12-28 | Rezept"],
    ["diese Woche", "2026-12-28 … 2027-01-03 | "],
    ["Urlaub in der letzten Woche", "2026-12-21 … 2026-12-27 | Urlaub"],
    ["Urlaub letzten Monat", "2026-11-01 … 2026-11-30 | Urlaub"],
    ["letztes Jahr", "2025-01-01 … 2025-12-31 | "],
    ["in den letzten drei Tagen Steuer", "2026-12-27 … 2026-12-30 | Steuer"],
    ["die letzten Tage", "2026-12-23 … 2026-12-30 | "],
    ["vor zwei Tagen", "2026-12-28 … 2026-12-28 | "],
    ["vor ein paar Tagen Fahrrad", "2026-12-23 … 2026-12-29 | Fahrrad"],
    ["vor einer Woche", "2026-12-20 … 2026-12-26 | "],
    ["am Montag Rezept", "2026-12-28 … 2026-12-28 | Rezept"],
    // Am Mittwoch gesagt meint „am Mittwoch“ den der Vorwoche, nicht heute.
    ["am Mittwoch", "2026-12-23 … 2026-12-23 | "],
    ["Garten im November", "2026-11-01 … 2026-11-30 | Garten"],
    ["Garten im Mai 2025", "2025-05-01 … 2025-05-31 | Garten"],
    ["am 24.12. Geschenke", "2026-12-24 … 2026-12-24 | Geschenke"],
    ["vom 3. Oktober", "2026-10-03 … 2026-10-03 | "],
    ["31.12.", "2025-12-31 … 2025-12-31 | "],
    ["24.12. 50 Euro", "2026-12-24 … 2026-12-24 | 50 Euro"],
    ["am 24. 12. 2025", "2025-12-24 … 2025-12-24 | "],
    ["28.12.25", "2025-12-28 … 2025-12-28 | "],
    ["2026-12-01", "2026-12-01 … 2026-12-01 | "],
  ])("versteht „%s“", (text, erwartet) => {
    expect(gelesen(text)).toBe(erwartet);
  });

  it.each([
    ["yesterday invoice", "2026-12-29 … 2026-12-29 | invoice"],
    ["invoice last week", "2026-12-21 … 2026-12-27 | invoice"],
    ["3 days ago", "2026-12-26 … 2026-12-28 | "],
    ["on Friday", "2026-12-25 … 2026-12-25 | "],
    ["garden in October", "2026-10-01 … 2026-10-31 | garden"],
  ])("versteht auf Englisch „%s“", (text, erwartet) => {
    expect(gelesen(text)).toBe(erwartet);
  });

  it.each(["Rechnung", "Montagsgericht", "Heutelbeck", "Version 3.12.1", "Mai", "32.13.", "am 30.2.", "vor zwei Türen", "Die Woche der Wahrheit", "Preis 24.12"])("lässt „%s“ als Suchwort stehen", (text) => {
    expect(gelesen(text)).toBe(`– | ${text}`);
  });

  it("rechnet am Montag und über den Jahreswechsel richtig", () => {
    const montag = new Date(2027, 0, 4, 8, 0);
    expect(gelesen("diese Woche", montag)).toBe("2027-01-04 … 2027-01-10 | ");
    expect(gelesen("letzte Woche", montag)).toBe("2026-12-28 … 2027-01-03 | ");
    expect(gelesen("letzten Monat", montag)).toBe("2026-12-01 … 2026-12-31 | ");
    expect(gelesen("im Januar", montag)).toBe("2027-01-01 … 2027-01-31 | ");
    expect(gelesen("im Februar", montag)).toBe("2026-02-01 … 2026-02-28 | ");
  });

  it("nennt die Worte, die es als Zeit verstanden hat", () => {
    expect(readPeriod("Kerze am Montag gefragt", JETZT).period?.phrase).toBe("am Montag");
  });
});
