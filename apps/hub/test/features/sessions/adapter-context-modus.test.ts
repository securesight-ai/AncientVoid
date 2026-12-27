import { describe, expect, it } from "vitest";
import { createDefaultAdapterContext, type AdapterContextFactoryDeps } from "../../../src/features/sessions/application/adapter-context.ts";

/** ADR-0033 Nachtrag (BUG-0484): der Adapter sieht beim `recover()` den Modus, den der Hub gespeichert hat. */
describe("AdapterContext: der Modus der Session", () => {
  const record: { id: string; permissionMode: string | null } = { id: "s1", permissionMode: null };
  const context = createDefaultAdapterContext({
    session: { abort: new AbortController(), record, workdir: "/tmp" },
  } as unknown as AdapterContextFactoryDeps);

  it("steht live im Kontext, null ohne Wahl", () => {
    expect(context.permissionMode).toBeNull();
    record.permissionMode = "auto";
    expect(context.permissionMode).toBe("auto");
  });
});
