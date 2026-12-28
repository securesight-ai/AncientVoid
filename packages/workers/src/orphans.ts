/**
 * BUG-0034: workers of throwaway hubs (messlauf, e2e without teardown)
 * survive their hub — nobody adopts them ever again (ADR-0014 recovery
 * needs a living hub with the same dataDir). Discovery + a safe decision:
 *
 * - A tmux server whose socket lives under a /tmp root without a live hub
 *   is a whole orphan — killed as a server (the messlauf pattern: one
 *   dedicated server per throwaway root).
 * - The default server carries the production hub's workers: a session is
 *   orphaned only when its `@ancientvoid_logdir` no longer exists on disk.
 *   Sessions without that marker (older hubs) stay — never guess.
 * - BUG-0387: processes outside tmux (session-processes.ts): a session's
 *   processes whose tmux session and session directory are both gone.
 */
import { spawn } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { decideSessionOrphans, isUnder, liveHubRoots, procReader, readSessionProcesses, stripDeletedSuffix, type ProcReader, type SessionProcess } from "./session-processes.ts";

export const DEFAULT_SERVER = "default";

export interface ServerWorkers {
  /** "default" or the throwaway root the server's socket lives under. */
  server: string;
  sessions: {
    name: string;
    owner: string;
    logDir: string | null;
    /** T17.5/ADR-0037: @ancientvoid_session marker, when the spawning hub set it. */
    sessionId?: string;
    /** T17.6: pane cwd (#{pane_current_path}) — prune's fallback signal. */
    cwd?: string;
  }[];
}

export interface OrphanDecision {
  killServers: string[];
  killSessions: { server: string; name: string }[];
  /** BUG-0387: session processes by PID — killed with SIGTERM, then SIGKILL. Never by name. */
  killProcesses: SessionProcess[];
}

/** Every tmux server a ancientvoid worker could live in: the user's default plus
 * every /tmp root that carries a tmux socket (the throwaway pattern). */
export function discoverTmuxServers(tmp: string = tmpdir(), uid: number = process.getuid?.() ?? 0): string[] {
  const roots: string[] = [];
  for (const entry of readdirSync(tmp, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    if (existsSync(join(tmp, entry.name, `tmux-${uid}`, "default"))) roots.push(join(tmp, entry.name));
  }
  return roots;
}

/** Pure: what to kill, given the servers' sessions, the roots of live hubs
 * and a directory-existence check. Everything unmarked or live stays. */
export function decideOrphans(servers: readonly ServerWorkers[], liveRoots: ReadonlySet<string>, dirExists: (dir: string) => boolean): OrphanDecision {
  const decision: OrphanDecision = { killServers: [], killSessions: [], killProcesses: [] };
  for (const { server, sessions } of servers) {
    if (server === DEFAULT_SERVER) {
      for (const s of sessions) {
        if (s.logDir !== null && !dirExists(s.logDir)) decision.killSessions.push({ server, name: s.name });
      }
      continue;
    }
    if (liveRoots.has(server)) continue;
    if (sessions.length > 0) decision.killServers.push(server);
  }
  return decision;
}

/**
 * BUG-0500: Ein Wegwerf-Server wird über seinen Socket-Pfad angesprochen, nie über `TMUX_TMPDIR` — ist der
 * Ordner inzwischen weg, nimmt tmux sonst still den Standard-Server mit allen Sessions des laufenden Hubs.
 */
function tmux(server: string, args: string[]): Promise<{ code: number; stdout: string }> {
  const socket = server === DEFAULT_SERVER ? [] : ["-S", join(server, `tmux-${process.getuid?.() ?? 0}`, "default")];
  return new Promise((resolve) => {
    const child = spawn("tmux", [...socket, ...args], {
      env: { ...process.env, TMUX: "" },
      stdio: ["ignore", "pipe", "ignore"],
    });
    let stdout = "";
    child.stdout.on("data", (c) => (stdout += c));
    child.on("error", () => resolve({ code: 1, stdout: "" }));
    child.on("close", (code) => resolve({ code: code ?? 1, stdout }));
  });
}

/** One server's ancientvoid sessions with their owner and log dir. */
export async function listServerWorkers(server: string): Promise<ServerWorkers> {
  const res = await tmux(server, [
    "list-sessions",
    "-F",
    "#{session_name}\t#{@ancientvoid_owner}\t#{@ancientvoid_logdir}\t#{@ancientvoid_session}\t#{pane_current_path}",
  ]);
  if (res.code !== 0) return { server, sessions: [] };
  const sessions = res.stdout
    .trim()
    .split("\n")
    .filter((l) => l.startsWith("ancientvoid-"))
    .map((l) => {
      const [name, owner, logDir, sessionId, cwd] = l.split("\t");
      return {
        name: name ?? "",
        owner: owner ?? "",
        logDir: logDir && logDir.length > 0 && logDir !== "" ? logDir : null,
        ...(sessionId ? { sessionId } : {}),
        ...(cwd ? { cwd } : {}),
      };
    })
    .filter((s) => s.name.length > 0);
  return { server, sessions };
}

/** Find what a prune would kill right now (dry run). */
export async function findOrphanedWorkers(tmp: string = tmpdir(), reader: ProcReader = procReader()): Promise<OrphanDecision> {
  const servers = [DEFAULT_SERVER, ...discoverTmuxServers(tmp)];
  const listed = await Promise.all(servers.map((s) => listServerWorkers(s)));
  const liveRoots = liveHubRoots(reader.environ, reader.pids());
  const decision = decideOrphans(listed, liveRoots, (dir) => existsSync(dir));
  const tmuxSessionIds = new Set(listed.flatMap((s) => s.sessions.flatMap((w) => (w.sessionId ? [w.sessionId] : []))));
  decision.killProcesses = decideSessionOrphans(readSessionProcesses(reader), tmuxSessionIds, liveRoots, (root, id) => existsSync(join(root, "sessions", id)));
  return decision;
}

/** Kill what findOrphanedWorkers found. Returns the decision it acted on. */
export async function pruneOrphanedWorkers(tmp: string = tmpdir(), reader: ProcReader = procReader()): Promise<OrphanDecision> {
  const decision = await findOrphanedWorkers(tmp, reader);
  for (const server of decision.killServers) await tmux(server, ["kill-server"]);
  for (const { server, name } of decision.killSessions) await tmux(server, ["kill-session", "-t", name]);
  await terminateProcesses(decision.killProcesses, (pid) => process.kill(pid, 0));
  return decision;
}

/** SIGTERM, a grace period, SIGKILL for what survived — strictly by PID. */
export async function terminateProcesses(procs: readonly { pid: number }[], isAlive: (pid: number) => boolean = (pid) => process.kill(pid, 0), graceMs = 1500): Promise<void> {
  for (const { pid } of procs) signal(pid, "SIGTERM");
  const deadline = Date.now() + graceMs;
  let survivors = procs.filter(({ pid }) => isAlive(pid));
  while (survivors.length > 0 && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 50));
    survivors = survivors.filter(({ pid }) => isAlive(pid));
  }
  for (const { pid } of survivors) signal(pid, "SIGKILL");
}

/** BUG-0385: every process carrying the session marker whose cwd lies in the
 * session's worktree (exact prefix, `(deleted)` stripped) — terminated by PID.
 * Returns the PIDs. Without /proc the reader yields no PIDs: nothing happens. */
export async function terminateSessionWorktreeProcesses(sessionId: string, worktreePath: string, reader: ProcReader = procReader()): Promise<number[]> {
  const procs = readSessionProcesses(reader).filter(
    (p) => p.sessionId === sessionId && p.cwd !== null && isUnder(stripDeletedSuffix(p.cwd), worktreePath),
  );
  await terminateProcesses(procs);
  return procs.map((p) => p.pid);
}

function signal(pid: number, sig: NodeJS.Signals): void {
  try {
    process.kill(pid, sig);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ESRCH") throw err;
  }
}
