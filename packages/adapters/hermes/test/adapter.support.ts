import type { WorkerProcess } from "@ancientvoid/contracts";

export function fakeHermesProcess(
  stdout: string,
  stderr = "",
  exitCode: number | null = 0,
  /** Split stderr into N arbitrary chunks to model tmux runner chunking. */
  stderrChunks = 1,
): WorkerProcess {
  const stdoutCbs = new Set<(chunk: string) => void>();
  const stderrCbs = new Set<(chunk: string) => void>();
  const exitCbs = new Set<(code: number | null) => void>();
  setTimeout(async () => {
    for (const cb of stdoutCbs) cb(stdout);
    const size = Math.max(1, Math.ceil(stderr.length / stderrChunks));
    for (let i = 0; i < stderr.length; i += size) {
      for (const cb of stderrCbs) cb(stderr.slice(i, i + size));
    }
    await new Promise((r) => setTimeout(r, 0));
    for (const cb of exitCbs) cb(exitCode);
  }, 0);
  return {
    onStdout: (cb) => stdoutCbs.add(cb),
    onStderr: (cb) => stderrCbs.add(cb),
    onExit: (cb) => exitCbs.add(cb),
    write: () => undefined,
    kill: async () => undefined,
    exited: () => new Promise((resolve) => exitCbs.add((code) => resolve({ code }))),
  };
}

// The literal stderr captured from the real binary (2026-10-03):
// leading blank line, then `session_id: <sid>`.
export const REAL_STDERR = "\nsession_id: 20261003_202145_0ee92a";
