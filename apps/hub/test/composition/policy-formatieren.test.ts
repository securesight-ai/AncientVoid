import { describe, expect, it } from "vitest";
import { POLICY } from "@ancientvoid/contracts";
import { operationOf } from "../../src/composition/policy-operations.ts";

describe("Formatieren im Editor (EPIC-P128 T128.21)", () => {
  it("darf nur ein Mensch auslösen, denn es kann ein Programm des Projekts starten", () => {
    const operation = operationOf("POST", "/api/code/format?project=x&path=a.py", undefined);
    expect(operation).toBe("files.writeWorkspace");
    const { human, ...others } = POLICY[operation!];
    expect(human).not.toBe("deny");
    expect(new Set(Object.values(others))).toEqual(new Set(["deny"]));
  });
});
