import { describe, expect, it } from "vitest";
import { createCodeFeature, defaultCodeIo } from "../../../src/features/code/index.ts";

/** EPIC-P112 T112.124: die Feature-Fassade arbeitet über das I/O ihrer Instanz, nicht über einen Modulzustand. */
describe("code: I/O pro Instanz", () => {
  it("zwei Fassaden lösen Pfade über ihr eigenes realpath auf", async () => {
    const make = (prefix: string) => createCodeFeature({ projectRoots: [], io: { ...defaultCodeIo(), realpath: async (p) => `${prefix}${p}` } });
    const one = make("/eins");
    const two = make("/zwei");
    expect(await one.canonicalPath("/x")).toBe("/eins/x");
    expect(await two.canonicalPath("/x")).toBe("/zwei/x");
    expect(await one.canonicalPath("/y")).toBe("/eins/y");
  });

  it("zwei Fassaden prüfen Projektpfade gegen ihre eigenen Wurzeln und ihr eigenes I/O", async () => {
    const alles = (real: string) => ({ ...defaultCodeIo(), probePath: async () => "exists" as const, realpath: async (p: string) => (p === "/wurzel-a/p" ? real : p) });
    const one = createCodeFeature({ projectRoots: ["/wurzel-a"], io: alles("/wurzel-a/p") });
    const two = createCodeFeature({ projectRoots: ["/wurzel-a"], io: alles("/anderswo/p") });
    expect(await one.isProjectAllowed("/wurzel-a/p")).toBe(true);
    expect(await two.isProjectAllowed("/wurzel-a/p")).toBe(false);
    expect(await one.isProjectAllowed("/wurzel-a/p")).toBe(true);
  });
});
