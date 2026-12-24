import { describe, expect, it } from "vitest";
import { PULL_REQUEST_NOT_MEASURED, PullRequestState } from "../../src/sessions/pull-request-state.ts";

/** EPIC-P123 T123.3 / ADR-0163: Form und Strenge des PR-Zustands einer Session. */
describe("PullRequestState (EPIC-P123 T123.3, ADR-0163)", () => {
  it("die noch nicht gemessene Lage ist unbekannt ohne Fehlergrund und erfüllt ihren eigenen Vertrag", () => {
    expect(PullRequestState.parse(PULL_REQUEST_NOT_MEASURED)).toEqual(PULL_REQUEST_NOT_MEASURED);
    expect(PULL_REQUEST_NOT_MEASURED).toEqual({ outcome: "unknown", number: null, title: null, error: null, ci: null, measuredAt: null });
  });

  it("ein offener PR trägt Nummer, reinen Titel und Zeitpunkt; ein nicht ablesbarer seine Fehlerklasse", () => {
    expect(PullRequestState.safeParse({ outcome: "open", number: 1737, title: "! F hub: …", error: null, ci: "red", measuredAt: "2026-12-24T12:00:00.000Z" }).success).toBe(true);
    expect(PullRequestState.safeParse({ outcome: "unknown", number: null, title: null, error: "rate-limited", ci: null, measuredAt: null }).success).toBe(true);
    expect(PullRequestState.safeParse({ outcome: "none", number: null, title: null, error: null, ci: null, measuredAt: "2026-12-24T12:00:00.000Z" }).success).toBe(true);
  });

  it("der Vertrag ist streng: ein Feld mehr, eine Nummer ohne Wert, ein Titel über 200 oder eine unbekannte Fehlerklasse ist kein Zustand", () => {
    expect(PullRequestState.safeParse({ ...PULL_REQUEST_NOT_MEASURED, ci: "läuft" }).success).toBe(false);
    expect(PullRequestState.safeParse({ ...PULL_REQUEST_NOT_MEASURED, unbekanntesFeld: 1 }).success).toBe(false);
    expect(PullRequestState.safeParse({ ...PULL_REQUEST_NOT_MEASURED, number: 0 }).success).toBe(false);
    expect(PullRequestState.safeParse({ ...PULL_REQUEST_NOT_MEASURED, number: 1.5 }).success).toBe(false);
    expect(PullRequestState.safeParse({ ...PULL_REQUEST_NOT_MEASURED, title: "x".repeat(201) }).success).toBe(false);
    expect(PullRequestState.safeParse({ ...PULL_REQUEST_NOT_MEASURED, error: "gemergt" }).success).toBe(false);
    expect(PullRequestState.safeParse({ ...PULL_REQUEST_NOT_MEASURED, outcome: "green" }).success).toBe(false);
  });
});
