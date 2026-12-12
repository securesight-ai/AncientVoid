import { describe, expect, it } from "vitest";
import { policyFor } from "@ancientvoid/contracts";
import { operationOf } from "../../src/composition/policy-operations.ts";

/** EPIC-P99 (ADR-0144): Entwürfe ansehen ist Lesen; die Entscheidung festhalten ist Menschensache. */
describe("policy: Mockup-Werkstatt", () => {
  it("Ansehen läuft über `read`, die Entscheidung über `settings.manage`", () => {
    expect(operationOf("GET", "/api/mockups?project=x", undefined)).toBe("read");
    expect(operationOf("GET", "/api/mockups/satz/render?project=x&path=a.html", undefined)).toBe("read");
    expect(operationOf("POST", "/api/mockups/satz/decision?project=x", { variants: { a: "b" } })).toBe("settings.manage");
  });

  it("ein Agent darf keine Entscheidung festhalten", () => {
    expect(policyFor("settings.manage", "agent:pi")).toBe("deny");
    expect(policyFor("settings.manage", "pc")).toBe("allow");
  });
});
