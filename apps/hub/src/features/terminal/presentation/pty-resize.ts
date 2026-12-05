import { spawn } from "node:child_process";
import { readFile, readlink } from "node:fs/promises";

/**
 * ADR-0087 Nachtrag 2026-11-28: PTY-Resize ohne natives Modul. `script`
 * hält den PTY-Master; sein direktes Kind (Shell/TUI) hält den Slave als
 * fd 0. /proc/<pid>/task/<pid>/children liefert das Kind, readlink dessen
 * fd 0 — `stty -F <slave> rows R cols C` setzt TIOCSWINSZ, der Kernel
 * schickt SIGWINCH an die Vordergrund-Gruppe. Linux-only wie `script`
 * selbst; alles best effort, nie werfend.
 */

async function readChildren(pid: number): Promise<string[]> {
  try {
    const raw = await readFile(`/proc/${pid}/task/${pid}/children`, "utf8");
    return raw.split(/\s+/).filter(Boolean);
  } catch {
    return [];
  }
}

async function readFd0(pid: string): Promise<string | null> {
  try {
    return await readlink(`/proc/${pid}/fd/0`);
  } catch {
    return null;
  }
}

/**
 * PTY-Slave des (einzigen) direkten Kindprozesses von `pid` — nur fd 0,
 * der wirklich ein /dev/pts-N ist; Pipes (ssh-Ziele) geben null.
 */
export async function ptySlavePath(
  pid: number,
  children: (pid: number) => Promise<string[]> = readChildren,
  fd0: (pid: string) => Promise<string | null> = readFd0,
): Promise<string | null> {
  for (const child of await children(pid)) {
    const link = await fd0(child);
    if (link !== null && link.startsWith("/dev/pts/")) return link;
  }
  return null;
}

function runStty(args: string[]): Promise<boolean> {
  return new Promise((resolve) => {
    const child = spawn("stty", args, { stdio: "ignore" });
    child.on("error", () => resolve(false));
    child.on("close", (code) => resolve(code === 0));
    const kill = setTimeout(() => child.kill("SIGKILL"), 2_000);
    kill.unref();
  });
}

/** Fenstergröße des PTY setzen — SIGWINCH inklusive. */
export async function resizePty(
  slave: string,
  cols: number,
  rows: number,
  run: (args: string[]) => Promise<boolean> = runStty,
): Promise<boolean> {
  return run(["-F", slave, "rows", String(rows), "cols", String(cols)]);
}
