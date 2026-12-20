import { describe, expect, it } from "vitest";
import { policyFor } from "@ancientvoid/contracts";
import { operationOf } from "../../src/composition/policy-operations.ts";

/** EPIC-P96 T96.14 S1: Anlegen ist eine eigene Operation; Stop/Resume/Cancel bleiben `fabric.control`. */
describe("policy: Fabric-Projekt anlegen (T96.14)", () => {
  it("POST /api/fabric/projects ist fabric.create (auch mit Schrägstrich)", () => {
    expect(operationOf("POST", "/api/fabric/projects", {})).toBe("fabric.create");
    expect(operationOf("POST", "/api/fabric/projects/", {})).toBe("fabric.create");
  });

  it("Steuerung und Lesen behalten ihre Operation", () => {
    expect(operationOf("POST", "/api/fabric/projects/p1/stop", {})).toBe("fabric.control");
    expect(operationOf("POST", "/api/fabric/projects/p1/cancel", {})).toBe("fabric.control");
    expect(operationOf("GET", "/api/fabric/projects", undefined)).toBe("fabric.read");
    expect(operationOf("DELETE", "/api/fabric/projects", undefined)).toBe("fabric.control");
  });

  it("ein Agent kommt über den Weg nicht durch, der Mensch schon", () => {
    expect(policyFor(operationOf("POST", "/api/fabric/projects", {})!, "agent:pi")).toBe("deny");
    expect(policyFor(operationOf("POST", "/api/fabric/projects", {})!, "handy")).toBe("allow");
  });
});
