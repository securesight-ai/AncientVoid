import { describe, expect, it } from "vitest";
import { policyFor } from "@ancientvoid/contracts";
import { operationOf } from "../../src/composition/policy-operations.ts";

/** EPIC-P125 (ADR-0167): Die Einträge des Starters sind eine Menschenfläche; starten nur der Mensch. */
describe("policy: Apps des Rechners", () => {
  it("Lesen und Starten sind eigene Operationen, kein allgemeines `read`", () => {
    expect(operationOf("GET", "/api/apps/desktop", undefined)).toBe("apps.read");
    expect(operationOf("HEAD", "/api/apps/desktop", undefined)).toBe("apps.read");
    expect(operationOf("POST", "/api/apps/desktop/zen/start", undefined)).toBe("apps.start");
  });

  it("nur ein Mensch liest und startet — Agent, Flotte, Bridge, Companion und Display nicht", () => {
    for (const op of ["apps.read", "apps.start"] as const) {
      expect(policyFor(op, "pixel-9"), op).toBe("allow");
      for (const label of ["agent:pi", "fleet:home", "bridge:s1", "companion:pc", "display:nyx"]) {
        expect(policyFor(op, label), `${op} ${label}`).toBe("deny");
      }
    }
  });
});
