import { describe, expect, it } from "vitest";
import { defaultTerminalIo } from "../../../src/features/terminal/index.ts";
import { findHerdrOnPath } from "../../../src/features/terminal/application/herdr-target.ts";
import { resizePty } from "../../../src/features/terminal/application/pty-resize.ts";

/** T112.124: I/O ist Parameter — zwei Instanzen mit verschiedenem I/O beeinflussen sich nicht. */
describe("terminal: I/O als Parameter (T112.124)", () => {
  it("findHerdrOnPath fragt nur das übergebene I/O", () => {
    const a = { ...defaultTerminalIo(), isExecutable: (p: string) => p === "/a/herdr" };
    const b = { ...defaultTerminalIo(), isExecutable: (p: string) => p === "/b/herdr" };
    expect(findHerdrOnPath(a, "/a:/b")).toBe("/a/herdr");
    expect(findHerdrOnPath(b, "/a:/b")).toBe("/b/herdr");
  });

  it("resizePty ruft stty über das übergebene I/O", async () => {
    const calls: string[][] = [];
    const io = { ...defaultTerminalIo(), run: async (_cmd: string, args: string[]) => { calls.push(args); return true; } };
    expect(await resizePty(io, "/dev/pts/1", 80, 24)).toBe(true);
    expect(calls).toEqual([["-F", "/dev/pts/1", "rows", "24", "cols", "80"]]);
  });
});
