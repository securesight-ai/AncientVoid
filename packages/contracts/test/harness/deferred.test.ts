import { expect, it, vi } from "vitest";
import { deferAdapter } from "../../src/harness/deferred.ts";

it("bündelt gleichzeitige Aufrufe, gibt Fehler weiter und lässt den nächsten Versuch zu", async () => {
  const load = vi.fn(async () => { throw new Error("offline"); });
  const a = deferAdapter({
    id: "fixture", version: "1", capabilities: () => { throw new Error("unused"); },
    models: true, recover: false,
  }, load);
  expect(a.recover).toBeUndefined();
  expect(load).not.toHaveBeenCalled();
  await expect(Promise.all([a.models!(), a.models!()])).rejects.toThrow("offline");
  expect(load).toHaveBeenCalledTimes(1);
  await expect(a.models!()).rejects.toThrow("offline");
  expect(load).toHaveBeenCalledTimes(2);
});
