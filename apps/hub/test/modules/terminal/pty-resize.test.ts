import { describe, expect, it } from "vitest";
import { ptySlavePath, resizePty } from "../../../src/features/terminal/application/pty-resize.ts";
import { defaultTerminalIo } from "../../../src/features/terminal/index.ts";

const io = defaultTerminalIo();

/** ADR-0087 Nachtrag 2026-11-28: Live-Resize ohne natives PTY-Modul —
 * /proc/<script>/children liefert das Kind, dessen fd 0 der PTY-Slave ist;
 * stty -F setzt die Fenstergröße (TIOCSWINSZ schickt SIGWINCH). */
describe("ptySlavePath", () => {
  it("findet /dev/pts/N im fd 0 des direkten Kindprozesses", async () => {
    const path = await ptySlavePath(io, 100, async () => ["203"], async (pid) =>
      pid === "203" ? "/dev/pts/7" : null,
    );
    expect(path).toBe("/dev/pts/7");
  });

  it("prüft alle Kinder, bis eines einen PTY-Slave hat", async () => {
    const path = await ptySlavePath(io, 100, async () => ["203", "204"], async (pid) =>
      pid === "204" ? "/dev/pts/9" : null,
    );
    expect(path).toBe("/dev/pts/9");
  });

  it("Pipes statt PTY (ssh-Ziele) geben null", async () => {
    const path = await ptySlavePath(io, 100, async () => ["203"], async () => "pipe:[12345]");
    expect(path).toBeNull();
  });

  it("fehlendes /proc (leere children) gibt null statt zu werfen", async () => {
    expect(await ptySlavePath(io, 100, async () => [], async () => "/dev/pts/1")).toBeNull();
  });
});

describe("resizePty", () => {
  it("ruft stty -F <slave> rows <rows> cols <cols> auf", async () => {
    const calls: string[][] = [];
    const ok = await resizePty(io, "/dev/pts/7", 101, 31, async (argv) => {
      calls.push(argv);
      return true;
    });
    expect(ok).toBe(true);
    expect(calls).toEqual([["-F", "/dev/pts/7", "rows", "31", "cols", "101"]]);
  });

  it("Fehlschlag (Exit != 0) ist false, kein Wurf — best effort", async () => {
    expect(await resizePty(io, "/dev/pts/7", 80, 24, async () => false)).toBe(false);
  });
});
