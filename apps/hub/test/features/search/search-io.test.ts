import { describe, expect, it } from "vitest";
import type { SearchIo } from "../../../src/features/search/index.ts";
import { defaultSearchIo } from "../../../src/features/search/index.ts";
import { readProjectFile } from "../../../src/features/search/infrastructure/project-docs.ts";
import { isProjectPathAllowed } from "../../../src/features/search/application/project-policy.ts";

/** T112.124: I/O ist Parameter — zwei Aufrufe mit verschiedenem I/O beeinflussen sich nicht. */
function fakeIo(files: Record<string, string>, calls: string[]): SearchIo {
  return {
    ...defaultSearchIo(),
    realpath: async (p) => p,
    stat: async (p) =>
      p in files ? ({ isFile: () => true, isDirectory: () => false, size: files[p]!.length } as never) : null,
    readFileUtf8: async (p) => {
      calls.push(p);
      return files[p]!;
    },
    probePath: async (p) => (p in files ? "exists" : "missing"),
  };
}

describe("search: I/O als Parameter (T112.124)", () => {
  it("zwei readProjectFile-Aufrufe mit verschiedenem I/O sehen jeweils nur ihr eigenes", async () => {
    const callsA: string[] = [];
    const callsB: string[] = [];
    const a = fakeIo({ "/p/a.txt": "A" }, callsA);
    const b = fakeIo({ "/p/a.txt": "B" }, callsB);
    expect((await readProjectFile("/p", "a.txt", a))?.content).toBe("A");
    expect((await readProjectFile("/p", "a.txt", b))?.content).toBe("B");
    expect(callsA).toEqual(["/p/a.txt"]);
    expect(callsB).toEqual(["/p/a.txt"]);
  });

  it("isProjectPathAllowed fragt nur das übergebene I/O", async () => {
    const calls: string[] = [];
    const io = fakeIo({ "/root/x": "" }, calls);
    expect(await isProjectPathAllowed("/root/x", ["/root"], io)).toBe(true);
    expect(await isProjectPathAllowed("/elsewhere/x", ["/root"], fakeIo({}, calls))).toBe(false);
  });
});
