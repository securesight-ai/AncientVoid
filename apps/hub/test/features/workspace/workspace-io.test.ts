import { describe, expect, it } from "vitest";
import { defaultWorkspaceIo } from "../../../src/features/workspace/index.ts";
import { sha256 } from "../../../src/features/workspace/application/manifest-resolver.ts";
import { originRemoteUrl } from "../../../src/features/workspace/application/main-sync-git.ts";

/** T112.124: I/O ist Parameter — zwei Aufrufe mit verschiedenem I/O beeinflussen sich nicht. */
describe("workspace: I/O als Parameter (T112.124)", () => {
  it("sha256 nutzt genau das übergebene I/O", () => {
    const a = { ...defaultWorkspaceIo(), sha256Hex: () => "aaaa" };
    const b = { ...defaultWorkspaceIo(), sha256Hex: () => "bbbb" };
    expect(sha256("x", a)).toBe("aaaa");
    expect(sha256("x", b)).toBe("bbbb");
    expect(sha256("x", a)).toBe("aaaa");
  });

  it("originRemoteUrl fragt git über das übergebene I/O", async () => {
    const calls: string[][] = [];
    const io = {
      ...defaultWorkspaceIo(),
      execFile: async (_f: string, args: readonly string[]) => {
        calls.push([...args]);
        return { stdout: "git@example.org:x/y.git\n", stderr: "" };
      },
    };
    expect(await originRemoteUrl("/p", io)).toBe("git@example.org:x/y.git");
    expect(calls.length).toBe(1);
    expect(calls[0]).toContain("/p");
  });
});
