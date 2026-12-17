import { describe, it, expect } from "vitest";
import { basicFeatures, type Adapter, type AdapterCapabilities, type AdapterContext, type HarnessFeatures, type SessionSpec } from "@ancientvoid/contracts";
import { runContractTests } from "../src/index.ts";

/**
 * ADR-0155 (EPIC-P117 T117.3): `features.turnModel` ist optional — fehlend heißt aus.
 * Das Kit nimmt genau die beiden Werte des Vertrags an und lehnt jeden anderen ab,
 * damit ein Tippfehler in einer Fähigkeitserklärung nicht bis zum Hub kommt.
 * Only the capabilities check is asserted; the rest of the suite may
 * legitimately fail against this minimal fake.
 */
function fakeAdapter(turnModel: HarnessFeatures["turnModel"]): Adapter {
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
        features: basicFeatures({ followUp: false, interrupt: false, ...(turnModel !== undefined ? { turnModel } : {}) }),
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

async function capabilitiesCheck(turnModel: HarnessFeatures["turnModel"]) {
  const results = await runContractTests(() => fakeAdapter(turnModel), { skipRecover: true });
  return results.find((r) => r.name.startsWith("capabilities"))!;
}

describe("turnModel declaration check (ADR-0155)", () => {
  it("accepts a missing declaration — off is the honest default", async () => {
    const check = await capabilitiesCheck(undefined);
    expect(check.ok).toBe(true);
  });

  it("accepts the explicit off and the restart promise", async () => {
    expect((await capabilitiesCheck("none")).ok).toBe(true);
    expect((await capabilitiesCheck("restart")).ok).toBe(true);
  });

  it("rejects any other value — the contract has exactly two", async () => {
    const check = await capabilitiesCheck("configure" as "none");
    expect(check.ok).toBe(false);
    expect(check.detail).toMatch(/turnModel/);
  });
});
