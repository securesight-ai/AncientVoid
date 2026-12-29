import { describe, expect, it } from "vitest";
import { policyFor } from "@ancientvoid/contracts";
import { operationOf } from "../../src/composition/policy-operations.ts";

/** EPIC-P110 (ADR-0154, ADR-0173): Zustand und Dienste sind Lesen; die Datenorte kommen aus dem Vault-SSOT. */
describe("policy: Netz-Cockpit", () => {
  it("Zustand und Dienste laufen über `read`; die Datenorte sind Menschenfläche wie der Vault", () => {
    expect(operationOf("GET", "/api/netz/state", undefined)).toBe("read");
    expect(operationOf("GET", "/api/netz/dienste", undefined)).toBe("read");
    expect(operationOf("GET", "/api/netz/abzug", undefined)).toBe("read");
    expect(operationOf("GET", "/api/netz/datenorte?klasse=kalt", undefined)).toBe("settings.manage");
    expect(operationOf("GET", "/api/netz/traum", undefined)).toBe("settings.manage");
    expect(operationOf("GET", "/api/netz/traum/pakete", undefined)).toBe("settings.manage");
    expect(operationOf("PUT", "/api/netz/traum/pakete", { enabled: false })).toBe("settings.manage");
    expect(operationOf("GET", "/api/netz/traeume", undefined)).toBe("settings.manage");
  });

  it("ein Agent liest Zustand und Dienste, aber nicht die Datenorte", () => {
    expect(policyFor("read", "agent:pi")).toBe("allow");
    expect(policyFor("settings.manage", "agent:pi")).toBe("deny");
    expect(policyFor("settings.manage", "pc")).toBe("allow");
  });
});
