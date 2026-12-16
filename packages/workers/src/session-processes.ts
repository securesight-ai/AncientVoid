/**
 * BUG-0387: `orphans.ts` sees only tmux sessions. Processes started from a
 * session (pane children, preview servers) carry the marker
 * `ANCIENTVOID_SESSION_ID=<id>` in their environment — that marker plus the
 * cwd is what makes them visible after their tmux session is gone.
 *
 * All /proc readers are injectable so the decision is testable without /proc.
 */
import { readFileSync, readdirSync, readlinkSync } from "node:fs";
import { dirname, join, sep } from "node:path";

export interface ProcReader {
  pids(): number[];
  environ(pid: number): string | null;
  comm(pid: number): string | null;
  /** readlink /proc/<pid>/cwd — a deleted directory yields `<path> (deleted)`. */
  cwd(pid: number): string | null;
  /** systemd unit from the cgroup, when the process runs under one. */
  unit(pid: number): string | null;
}

export interface SessionProcess {
  pid: number;
  comm: string;
  sessionId: string;
  cwd: string | null;
  unit: string | null;
}

export function procReader(): ProcReader {
  return {
    pids: processPids,
    environ: readProcEnviron,
    comm: (pid) => readText(`/proc/${pid}/comm`, (s) => s.trim()),
    cwd: (pid) => readText(`/proc/${pid}/cwd`, (s) => s, true),
    unit: (pid) => readText(`/proc/${pid}/cgroup`, unitFromCgroup),
  };
}

function processPids(): number[] {
  try {
    return readdirSync("/proc")
      .map((d) => Number(d))
      .filter((n) => Number.isInteger(n) && n > 0);
  } catch {
    return [];
  }
}

function readProcEnviron(pid: number): string | null {
  return readText(`/proc/${pid}/environ`, (s) => s);
}

function readText(path: string, pick: (raw: string) => string | null, link = false): string | null {
  try {
    return pick(link ? readlinkSync(path) : readFileSync(path, "utf8"));
  } catch {
    return null;
  }
}

function unitFromCgroup(cgroup: string): string | null {
  const match = /(?:^|\n)[^:]*:[^:]*:\/(?:[^/\n]+\/)*(user@[^.]+\.(?:service|scope)|[^/\n]+\.(?:service|scope))(?:\/|\n|$)/.exec(cgroup);
  return match ? match[1]! : null;
}

/** Marker of a session-started process, when its environment carries one. */
export function sessionIdFromEnviron(environ: string | null): string | null {
  const match = /\0ANCIENTVOID_SESSION_ID=([^\0]+)/.exec(environ ?? `\0`);
  return match ? match[1]! : null;
}

/** `<path> (deleted)` → `<path>`: the kernel's readlink suffix for a removed cwd. */
export function stripDeletedSuffix(path: string): string {
  return path.endsWith(" (deleted)") ? path.slice(0, -" (deleted)".length) : path;
}

/** Exact path-prefix on segment boundaries (`/a/bc` is not under `/a/b`). */
export function isUnder(path: string, dir: string): boolean {
  return path === dir || path.startsWith(dir.endsWith(sep) ? dir : dir + sep);
}

/** Every process carrying a session marker. Without a readable cwd there is no proof — kept with cwd null. */
export function readSessionProcesses(reader: ProcReader = procReader()): SessionProcess[] {
  const result: SessionProcess[] = [];
  for (const pid of reader.pids()) {
    const sessionId = sessionIdFromEnviron(reader.environ(pid));
    if (!sessionId) continue;
    const comm = reader.comm(pid);
    if (comm === null) continue;
    result.push({ pid, comm, sessionId, cwd: reader.cwd(pid), unit: reader.unit(pid) });
  }
  return result;
}

/** Roots of running hubs: their ANCIENTVOID_CONFIG's directory (a hub lives in
 * its config's root — throwaway and production alike). Same user only. */
export function liveHubRoots(readEnviron: (pid: number) => string | null = readProcEnviron, pids: readonly number[] = processPids()): Set<string> {
  const roots = new Set<string>();
  for (const pid of pids) {
    const environ = readEnviron(pid);
    if (environ === null) continue;
    const match = /(?:^|\0)ANCIENTVOID_CONFIG=([^\0]+)/.exec(environ);
    if (match) roots.add(dirname(match[1]!));
  }
  return roots;
}

/** Pure (BUG-0387). A process is an orphan exactly when
 * (1) it carries the marker (given: `procs` come from readSessionProcesses),
 * (2) no tmux server has a session `@ancientvoid_session=<id>`,
 * (3) at least one live hub root lacks `sessions/<id>` — and the process's
 * cwd (deleted suffix stripped) lies under that root's `worktrees/<id>`.
 * Shared processes with a cwd elsewhere (an `omp daemon` serving other
 * sessions) stay; no live hub → nothing is an orphan (never guess). */
export function decideSessionOrphans(
  procs: readonly SessionProcess[],
  tmuxSessionIds: ReadonlySet<string>,
  liveRoots: ReadonlySet<string>,
  sessionExists: (root: string, sessionId: string) => boolean,
): SessionProcess[] {
  if (liveRoots.size === 0) return [];
  return procs.filter((p) => {
    if (tmuxSessionIds.has(p.sessionId) || p.cwd === null) return false;
    const cwd = stripDeletedSuffix(p.cwd);
    for (const root of liveRoots) {
      if (sessionExists(root, p.sessionId)) continue;
      if (isUnder(cwd, join(root, "worktrees", p.sessionId))) return true;
    }
    return false;
  });
}
