// BUG-0385: deleting a session ends the processes started from it (marker
// ANCIENTVOID_SESSION_ID, cwd in the session's worktree). Real child
// processes, real /proc — skipped where there is none.
import { describe, expect, it } from "vitest";
import { spawn, execFile, type ChildProcess } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import type { HubLogger } from "@ancientvoid/contracts";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { HubDatabase } from "../../../src/composition/db.ts";
import { WorktreeManager } from "../../../src/features/workspace/infrastructure/worktree.ts";
import { ProcessRunner } from "@ancientvoid/workers";
import { createAdapter as createDummy } from "@ancientvoid/adapter-dummy";
import { createSessionManager } from "../../support/session-manager.ts";
import { waitFor } from "./session-manager.support.ts";
import { createNodeWorkspaceIo } from "../../../src/features/workspace/index.ts";

const io = createNodeWorkspaceIo(process.env);

const execFileAsync = promisify(execFile);
const hasProc = existsSync("/proc/self/environ");

const alive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

async function startSleeper(cwd: string, marker: string | null): Promise<ChildProcess> {
  const child = spawn("sleep", ["60"], {
    cwd,
    env: { PATH: process.env.PATH ?? "/usr/bin", ...(marker ? { ANCIENTVOID_SESSION_ID: marker } : {}) },
    stdio: "ignore",
  });
  await new Promise<void>((resolve, reject) => {
    child.once("spawn", () => resolve());
    child.once("error", reject);
  });
  // /proc/<pid>/environ shows the marker only after exec.
  const pid = child.pid!;
  await waitFor(async () => (readEnviron(pid) ?? "").includes("PATH="));
  return child;
}

function readEnviron(pid: number): string | null {
  try {
    return readFileSync(`/proc/${pid}/environ`, "utf8");
  } catch {
    return null;
  }
}

interface Fixture {
  manager: ReturnType<typeof createSessionManager>;
  worktrees: WorktreeManager;
  worktreeOf(id: string): string;
  project: string;
  cleanup(): Promise<void>;
}

async function fixture(extra: { logger?: HubLogger; terminateSessionProcesses?: (sessionId: string, worktreePath: string) => Promise<number[]> } = {}): Promise<Fixture> {
  const dirs = {
    dir: await mkdtemp(join(tmpdir(), "ancientvoid-del-")),
    repoDir: await mkdtemp(join(tmpdir(), "ancientvoid-del-repo-")),
    worktreesOut: await mkdtemp(join(tmpdir(), "ancientvoid-del-wt-")),
  };
  await execFileAsync("git", ["-C", dirs.repoDir, "init", "-q", "-b", "main"]);
  await execFileAsync("git", ["-C", dirs.repoDir, "config", "user.email", "t@ancientvoid.local"]);
  await execFileAsync("git", ["-C", dirs.repoDir, "config", "user.name", "ancientvoid test"]);
  await writeFile(join(dirs.repoDir, "a.txt"), "hi\n");
  await execFileAsync("git", ["-C", dirs.repoDir, "add", "a.txt"]);
  await execFileAsync("git", ["-C", dirs.repoDir, "commit", "-q", "-m", "initial"]);

  const registry = new AdapterRegistry();
  registry.register("dummy", createDummy, { eventsPerSecond: 1, autoStopAfterEvents: 1 });
  const worktrees = new WorktreeManager(dirs.worktreesOut, io);
  const manager = createSessionManager({
    db: new HubDatabase(":memory:"),
    events: new EventStore(dirs.dir),
    adapters: registry,
    workers: new ProcessRunner(),
    workplace: worktrees,
    ...(extra.logger ? { observability: { logger: extra.logger } } : {}),
    ...(extra.terminateSessionProcesses ? { terminateSessionProcesses: extra.terminateSessionProcesses } : {}),
  });
  return {
    manager,
    worktrees,
    worktreeOf: (id) => worktrees.pathFor(id),
    project: dirs.repoDir,
    cleanup: async () => {
      await manager.shutdown().catch(() => undefined);
      for (const d of Object.values(dirs)) await rm(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    },
  };
}

/** Session im eigenen Worktree, idle, mit ungesicherter Änderung (Stop/Archive halten den Worktree dann). */
async function idleWorktreeSession(f: Fixture): Promise<{ id: string; worktree: string }> {
  const created = await f.manager.create({ adapter: "dummy", project: f.project });
  const worktree = f.worktreeOf(created.id);
  await waitFor(async () => f.manager.get(created.id)?.status === "idle");
  expect(f.manager.get(created.id)?.workspaceMode).toBe("worktree");
  await mkdir(join(worktree, "sub"));
  await writeFile(join(worktree, "note.txt"), "uncommitted\n");
  return { id: created.id, worktree };
}

async function deleteArchived(f: Fixture, id: string): Promise<boolean> {
  // Repro-Weg der Akte: DELETE einer archivierten Session stoppt sie und räumt den Worktree weg.
  f.manager.setArchived(id, true);
  return (await f.manager.delete(id)).ok;
}

describe.skipIf(!hasProc)("delete ends session processes (BUG-0385) — integration", () => {
  it("beendet nur Prozesse mit Marker und cwd im Worktree der gelöschten Session", async () => {
    const f = await fixture();
    const outside = await mkdtemp(join(tmpdir(), "ancientvoid-del-outside-"));
    const children: ChildProcess[] = [];
    try {
      const { id, worktree } = await idleWorktreeSession(f);

      const inRoot = await startSleeper(worktree, id);
      const inSub = await startSleeper(join(worktree, "sub"), id);
      const markedOutside = await startSleeper(outside, id);
      const unmarkedInside = await startSleeper(worktree, null);
      children.push(inRoot, inSub, markedOutside, unmarkedInside);
      expect(readEnviron(unmarkedInside.pid!)).not.toContain("ANCIENTVOID_SESSION_ID");

      expect(await deleteArchived(f, id)).toBe(true);
      expect(existsSync(worktree)).toBe(false);

      await waitFor(async () => !alive(inRoot.pid!) && !alive(inSub.pid!));
      expect(alive(markedOutside.pid!)).toBe(true);
      expect(alive(unmarkedInside.pid!)).toBe(true);
    } finally {
      for (const child of children) {
        if (child.pid !== undefined && alive(child.pid)) {
          try {
            process.kill(child.pid, "SIGKILL");
          } catch {
            // schon weg
          }
        }
      }
      await f.cleanup();
      await rm(outside, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  }, 20_000);

  it("ein Fehler beim Beenden scheitert das Löschen nicht und wird als warn sichtbar", async () => {
    const warnings: { msg: string; fields: Record<string, unknown> }[] = [];
    const logger: HubLogger = { debug: () => undefined, info: () => undefined, error: () => undefined, child: () => logger, warn: (msg, fields) => warnings.push({ msg, fields: fields ?? {} }) };
    const f = await fixture({
      logger,
      terminateSessionProcesses: async () => {
        throw new Error("/proc weg");
      },
    });
    try {
      const { id, worktree } = await idleWorktreeSession(f);
      expect(await deleteArchived(f, id)).toBe(true);
      expect(existsSync(worktree)).toBe(false);
      expect(warnings).toContainEqual({ msg: "session processes on delete not terminated", fields: { sessionId: id, err: "/proc weg" } });
    } finally {
      await f.cleanup();
    }
  }, 20_000);
});
