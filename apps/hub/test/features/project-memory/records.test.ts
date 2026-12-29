import { describe, expect, it } from "vitest";
import { memoryGaps, newestOf, parseDecision, parseExperiment } from "../../../src/features/project-memory/domain/records.ts";

const akte = (body: string, status = "open") => `---\nid: P0007\ntitle: Antworten brechen ab\nstatus: ${status}\narea: hub\n---\n\n# P0007\n\n## Attempts\n\n${body}\n`;

describe("Lernorte lesen (EPIC-P132 §3.4)", () => {
  it("zählt einen Versuch nur mit Ergebnis und Beleg als geprüft, deutsch wie englisch", () => {
    const text = akte(
      [
        "- V1 2026-12-22",
        "  - **Result:** 11 statt 22 Fehler",
        "  - **Evidence:** sim/messung.txt",
        "- V2 2026-12-23",
        "  - **Ergebnis:** erfüllt",
        "  - **Beleg:** Commit abc123",
        "- V3 2026-12-24",
        "  - **Result:** TODO",
        "  - **Evidence:** <file, commit or measurement>",
        "- V4 2026-12-25",
        "  - **Result:** erfüllt",
      ].join("\n"),
    );
    expect(parseExperiment("P0007-antworten.md", text, "2026-12-25T00:00:00.000Z")).toEqual({
      id: "P0007",
      title: "Antworten brechen ab",
      status: "open",
      at: "2026-12-25T00:00:00.000Z",
      attempts: 4,
      checked: 2,
    });
  });

  it("die Vorlage im Kommentar ist kein Versuch", () => {
    const vorlage = "<!-- Next attempt; replace this comment with it:\n- V1 YYYY-MM-DD\n  - **Result:** <only after the test>\n  - **Evidence:** <file>\n-->";
    expect(parseExperiment("P0001-x.md", akte(vorlage), null)).toMatchObject({ attempts: 0, checked: 0 });
  });

  it("liest Nummer, Titel und Status beider ADR-Formate", () => {
    expect(parseDecision("0153-regeln.md", "# ADR-0153 — Regeln\n\nStatus: angenommen (Nutzerauftrag) · Bezug: P114\n", null)).toMatchObject({ id: "0153", title: "Regeln", status: "angenommen" });
    expect(parseDecision("0176-zugang.md", "# 0176: Zugang\n\n- **Status:** accepted\n- **Date:** 2026-12-28\n", null)).toMatchObject({ id: "0176", title: "Zugang", status: "accepted" });
  });

  it("jede Lücke erscheint genau dann, wenn ihre Bedingung zutrifft (AC-P132-7)", () => {
    const ok = { id: "P1", title: "", status: "solved", at: "2026-12-02", attempts: 1, checked: 1 };
    const decision = { id: "0001", title: "", status: "accepted", at: "2026-12-03" };
    const base = { experiments: [ok], decisions: [decision], statusAt: "2026-12-04", statusExists: true, indexAt: "2026-12-02" };
    expect(memoryGaps(base)).toEqual([]);
    expect(newestOf(base)).toBe("2026-12-03");
    expect(memoryGaps({ ...base, experiments: [{ ...ok, attempts: 2 }] })).toEqual([{ kind: "attempt_without_result", ref: "P1" }]);
    expect(memoryGaps({ ...base, experiments: [{ ...ok, status: "open", attempts: 0, checked: 0 }] })).toEqual([{ kind: "open_without_attempt", ref: "P1" }]);
    expect(memoryGaps({ ...base, indexAt: "2026-12-01" })).toEqual([{ kind: "index_stale" }]);
    expect(memoryGaps({ ...base, statusAt: "2026-12-02" })).toEqual([{ kind: "status_stale" }]);
    expect(memoryGaps({ ...base, statusExists: false, statusAt: null })).toEqual([{ kind: "no_status" }]);
    expect(memoryGaps({ experiments: [], decisions: [], statusAt: null, statusExists: false, indexAt: null })).toEqual([]);
  });
});
