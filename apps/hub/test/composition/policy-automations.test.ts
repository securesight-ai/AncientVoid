import { describe, expect, it } from "vitest";
import { policyFor } from "@ancientvoid/contracts";
import { operationOf } from "../../src/composition/policy-operations.ts";

/** BUG-0508: Löschen ist Verwaltung wie Anlegen (ADR-0064) — ein Agent darf es nicht. */
describe("policy: Automation löschen", () => {
  it("ist `automations.manage`: Mensch ja, Agent nein", () => {
    expect(operationOf("DELETE", "/api/automations/a-1", undefined)).toBe("automations.manage");
    expect(policyFor("automations.manage", "pc")).toBe("allow");
    expect(policyFor("automations.manage", "agent:pi")).toBe("deny");
  });
});
