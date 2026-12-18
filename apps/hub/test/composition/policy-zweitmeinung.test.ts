import { describe, expect, it } from "vitest";
import { policyFor } from "@ancientvoid/contracts";
import { operationOf } from "../../src/composition/policy-operations.ts";

/**
 * EPIC-P117 T117.9 / ADR-0155 §3 „Rollen“: Vorschau der Zweitmeinung sehen Mensch und
 * Fleet, senden und abbrechen (T117.11) nur der Mensch — eigene Operationen, kein Rückfall
 * auf die Fallback-Regel (die ließe die Flotte draußen und Agenten nach Freigabe fragen).
 */
describe("policy: Zweitmeinung (EPIC-P117 T117.9)", () => {
  it("Vorschau und Versand sind eigene Operationen; Lesen bleibt Lesen", () => {
    const body = { requestId: "9f0c3d2e-1b4a-4c5d-8e6f-708192a3b4c5", kind: "message", subject: { seq: 4 }, adapter: "claude", model: null, blind: false };
    expect(operationOf("POST", "/api/sessions/s1/second-opinion/preview", body)).toBe("sessions.second_opinion.preview");
    expect(operationOf("POST", "/api/sessions/s1/second-opinion", { ...body, consent: "v1.1.{}.00" })).toBe("sessions.second_opinion.send");
    expect(operationOf("GET", "/api/sessions/s1/second-opinion", undefined)).toBe("read");
    // EPIC-P117 T117.11: der Abbruch ist eine eigene Operation — kein Rückfall auf die Fallback-Regel.
    expect(operationOf("POST", "/api/sessions/s1/second-opinion/9f0c3d2e-1b4a-4c5d-8e6f-708192a3b4c5/abort", {})).toBe("sessions.second_opinion.abort");
    // Kein Überlappen mit Steuerung, Reparatur oder Übergabe.
    expect(operationOf("POST", "/api/sessions/s1/steer", { kind: "prompt", text: "x" })).toBe("sessions.prompt");
    expect(operationOf("POST", "/api/sessions/s1/handover", { adapter: "claude", prompt: "x" })).toBeNull();
    expect(operationOf("POST", "/api/sessions/s1/second-opinionx", body)).toBeNull();
  });

  it("Vorschau: Mensch und Fleet; Versand: nur der Mensch — niemand sonst", () => {
    expect(policyFor("sessions.second_opinion.preview", "pixel-9")).toBe("allow");
    expect(policyFor("sessions.second_opinion.preview", "fleet:cachyos-ai")).toBe("allow");
    for (const label of ["agent:pi", "bridge:s1", "companion:pc", "display:flur", "automation:x"]) {
      expect(policyFor("sessions.second_opinion.preview", label), label).toBe("deny");
    }
    expect(policyFor("sessions.second_opinion.abort", "pixel-9")).toBe("allow");
    for (const label of ["fleet:cachyos-ai", "agent:pi", "bridge:s1", "companion:pc", "display:flur", "automation:x"]) {
      expect(policyFor("sessions.second_opinion.abort", label), label).toBe("deny");
    }
    expect(policyFor("sessions.second_opinion.send", "pixel-9")).toBe("allow");
    for (const label of ["fleet:cachyos-ai", "agent:pi", "bridge:s1", "companion:pc", "display:flur", "automation:x"]) {
      expect(policyFor("sessions.second_opinion.send", label), label).toBe("deny");
    }
  });
});
