import { describe, expect, it } from "vitest";
import type { SkillSuggestion } from "@ancientvoid/contracts";
import { localDay, noteShown, pickSuggestion } from "../../../src/features/skill-suggestions/domain/suggestions.ts";

const suggestion = (id: string): SkillSuggestion => ({
  id,
  commands: ["npm run lint", "npm test"],
  hits: 3,
  sessions: 2,
  lastSeenAt: "2026-12-20T10:03:00.000Z",
  scriptName: "scripts/npm-run.mjs",
  action: "create",
  skill: null,
});
const A = "a".repeat(64);
const B = "b".repeat(64);

describe("Skill-Vorschlag: höchstens eine neue Karte je Projekt und Tag (EPIC-P114 T114.9, PM114-7)", () => {
  it("nimmt den ersten noch nicht gezeigten Vorschlag, wenn heute noch keiner gezeigt wurde", () => {
    expect(pickSuggestion([suggestion(A), suggestion(B)], {}, "/p", "2026-12-20")).toEqual(suggestion(A));
    expect(pickSuggestion([suggestion(A)], { "/p": { day: "2026-12-19", ids: [] } }, "/p", "2026-12-20")).toEqual(suggestion(A));
  });

  it("zeigt am selben Tag keine zweite Karte, auch wenn ein weiterer Vorschlag unerledigt ist", () => {
    const memory = noteShown({}, "/p", A, "2026-12-20");
    expect(pickSuggestion([suggestion(A), suggestion(B)], memory, "/p", "2026-12-20")).toBeNull();
  });

  it("holt am nächsten Tag den nächsten nach, einen schon gezeigten nie wieder", () => {
    const memory = noteShown({}, "/p", A, "2026-12-20");
    expect(pickSuggestion([suggestion(A), suggestion(B)], memory, "/p", "2026-12-21")).toEqual(suggestion(B));
    expect(pickSuggestion([suggestion(A)], memory, "/p", "2026-12-21")).toBeNull();
  });

  it("zählt je Projekt: die Karte eines anderen Projekts sperrt nicht", () => {
    const memory = noteShown({}, "/q", A, "2026-12-20");
    expect(pickSuggestion([suggestion(A)], memory, "/p", "2026-12-20")).toEqual(suggestion(A));
  });

  it("merkt sich jede gezeigte Karte, nicht nur die letzte", () => {
    const memory = noteShown(noteShown({}, "/p", A, "2026-12-19"), "/p", B, "2026-12-20");
    expect(memory["/p"]).toEqual({ day: "2026-12-20", ids: [A, B] });
  });

  it("nimmt den Kalendertag des Geräts, nicht den von UTC", () => {
    expect(localDay(new Date(2026, 11, 20, 0, 5))).toBe("2026-12-20");
    expect(localDay(new Date(2026, 0, 2, 23, 55))).toBe("2026-01-02");
  });
});
