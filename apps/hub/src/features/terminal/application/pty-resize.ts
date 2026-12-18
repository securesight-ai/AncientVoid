import type { TerminalIo } from "./ports.ts";

/**
 * ADR-0087 Nachtrag 2026-11-28: PTY-Resize ohne natives Modul. `script`
 * hält den PTY-Master; sein direktes Kind (Shell/TUI) hält den Slave als
 * fd 0. /proc/<pid>/task/<pid>/children liefert das Kind, readlink dessen
 * fd 0 — `stty -F <slave> rows R cols C` setzt TIOCSWINSZ, der Kernel
 * schickt SIGWINCH an die Vordergrund-Gruppe. Linux-only wie `script`
 * selbst; alles best effort, nie werfend.
 * EPIC-P112 T112.32: /proc + stty hinter TerminalIo.
 */

async function readChildren(io: TerminalIo, pid: number): Promise<string[]> {
  try {
    const raw = await io.readFileUtf8(`/proc/${pid}/task/${pid}/children`);
    return raw.split(/\s+/).filter(Boolean);
  } catch {
    return [];
  }
}

async function readFd0(io: TerminalIo, pid: string): Promise<string | null> {
  try {
    return await io.readlink(`/proc/${pid}/fd/0`);
  } catch {
    return null;
  }
}

/**
 * PTY-Slave des (einzigen) direkten Kindprozesses von `pid` — nur fd 0,
 * der wirklich ein /dev/pts-N ist; Pipes (ssh-Ziele) geben null.
 */
export async function ptySlavePath(
  io: TerminalIo,
  pid: number,
  children: (pid: number) => Promise<string[]> = (p) => readChildren(io, p),
  fd0: (pid: string) => Promise<string | null> = (p) => readFd0(io, p),
): Promise<string | null> {
  for (const child of await children(pid)) {
    const link = await fd0(child);
    if (link !== null && link.startsWith("/dev/pts/")) return link;
  }
  return null;
}

/** Fenstergröße des PTY setzen — SIGWINCH inklusive. */
export async function resizePty(
  io: TerminalIo,
  slave: string,
  cols: number,
  rows: number,
  run: (args: string[]) => Promise<boolean> = (args) => io.run("stty", args),
): Promise<boolean> {
  return run(["-F", slave, "rows", String(rows), "cols", String(cols)]);
}
