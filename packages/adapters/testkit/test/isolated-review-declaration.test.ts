import { describe, it, expect } from "vitest";
import { basicFeatures, type Adapter, type AdapterCapabilities, type AdapterContext, type SessionSpec } from "@ancientvoid/contracts";
import { runContractTests } from "../src/index.ts";

/**
 * ADR-0155 §3 (EPIC-P117 T117.10): `features.isolatedReview` ist optional — fehlend heißt aus.
 * Das Kit nimmt nur true/false (oder fehlend) an, damit kein Versprechen in Worten („ja“) bis zum
 * Hub kommt, wo es über Werkzeuge und Arbeitsbaumzugriff entscheidet.
 * Only the capabilities check is asserted; the rest of the suite may
 * legitimately fail against this minimal fake.
 */
function fakeAdapter(isolatedReview: unknown): Adapter {
  return {
    id: "fake",
    version: "0.0.1",
    capabilities(): AdapterCapabilities {
      return {
        reasoning: false,
        tools: false,
        cost: false,
        steer: false,
        usage: false,
        nativeDiscovery: "none",
        nativeResume: "none",
        features: { ...basicFeatures({ followUp: false, interrupt: false }), ...(isolatedReview !== undefined ? { isolatedReview } : {}) } as AdapterCapabilities["features"],
      };
    },
    async start(_spec: SessionSpec, ctx: AdapterContext) {
      ctx.emit({ type: "system", summary: "fake", payload: {} });
      return { sessionId: "fake-session" };
    },
    async stop() {
      /* nothing to stop */
    },
  } as unknown as Adapter;
}

async function capabilitiesCheck(isolatedReview: unknown) {
  const results = await runContractTests(() => fakeAdapter(isolatedReview), { skipRecover: true });
  return results.find((r) => r.name.startsWith("capabilities"))!;
}

describe("isolatedReview declaration check (ADR-0155 §3, EPIC-P117 T117.10)", () => {
  it("accepts a missing declaration — off is the honest default", async () => {
    expect((await capabilitiesCheck(undefined)).ok).toBe(true);
  });

  it("accepts true and false", async () => {
    expect((await capabilitiesCheck(true)).ok).toBe(true);
    expect((await capabilitiesCheck(false)).ok).toBe(true);
  });

  it("rejects a promise in words or a number", async () => {
    for (const wert of ["yes", "true", 1, null]) {
      const check = await capabilitiesCheck(wert);
      expect(check.ok, String(wert)).toBe(false);
      expect(check.detail, String(wert)).toMatch(/isolatedReview/);
    }
  });
});
