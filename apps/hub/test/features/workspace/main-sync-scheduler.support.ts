import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Adapter, MainSyncSettings } from "@ancientvoid/contracts";
import { basicFeatures, MAIN_SYNC_DEFAULTS } from "@ancientvoid/contracts";
import { WorktreeManager, createNodeWorkspaceIo, type MainSyncCandidate } from "../../../src/features/workspace/index.ts";

export const execFileAsync = promisify(execFile);
export const io = createNodeWorkspaceIo(process.env);

export async function headSha(repo: string): Promise<string> {
  const { stdout } = await execFileAsync("git", ["-C", repo, "rev-parse", "HEAD"]);
  return stdout.trim();
}

export async function commit(repo: string, message: string, file: string, content = `${message}\n`): Promise<string> {
  await writeFile(join(repo, file), content);
  await execFileAsync("git", ["-C", repo, "add", "-A"]);
  await execFileAsync("git", ["-C", repo, "commit", "-q", "-m", message]);
  const { stdout } = await execFileAsync("git", ["-C", repo, "rev-parse", "HEAD"]);
  return stdout.trim();
}

export async function mkProject(base: string, name: string): Promise<{ repo: string; origin: string }> {
  const origin = join(base, `${name}-origin.git`);
  await execFileAsync("git", ["init", "-q", "--bare", "-b", "main", origin]);
  const repo = join(base, `${name}-repo`);
  await execFileAsync("git", ["init", "-q", "-b", "main", repo]);
  await execFileAsync("git", ["-C", repo, "config", "user.email", "test@ancientvoid.local"]);
  await execFileAsync("git", ["-C", repo, "config", "user.name", "ancientvoid test"]);
  await execFileAsync("git", ["-C", repo, "remote", "add", "origin", origin]);
  await commit(repo, "initial", "a.txt");
  await execFileAsync("git", ["-C", repo, "push", "-q", "-u", "origin", "main"]);
  return { repo, origin };
}

/** Liefert den neuen Stand von origin/main zurück. */
export async function advanceOrigin(origin: string, base: string, name: string, message: string, file?: string): Promise<string> {
  const other = join(base, `${name}-other`);
  await execFileAsync("git", ["clone", "-q", origin, other]);
  await execFileAsync("git", ["-C", other, "config", "user.email", "other@ancientvoid.local"]);
  await execFileAsync("git", ["-C", other, "config", "user.name", "ancientvoid other"]);
  const sha = await commit(other, message, file ?? `${message}.txt`);
  await execFileAsync("git", ["-C", other, "push", "-q", "origin", "main"]);
  await rm(other, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  return sha;
}

export async function fetchOrigin(repo: string): Promise<void> {
  await execFileAsync("git", ["-C", repo, "fetch", "-q", "origin", "+refs/heads/main:refs/remotes/origin/main"]);
}

/** Worktree auf dem lokalen HEAD anlegen (ohne Fetch — Stufe-1-Mechanik bleibt außen vor). */
export async function mkWorktree(repo: string, out: string, name: string): Promise<string> {
  const wt = new WorktreeManager(out, io);
  const created = await wt.create(name, repo);
  if (!created) throw new Error("worktree creation failed");
  return created.path;
}

export const settings = (patch: Partial<MainSyncSettings> = {}): MainSyncSettings => ({ ...MAIN_SYNC_DEFAULTS, ...patch });

/** Ein Kandidat des Takts: Session, Projekt, Arbeitsordner; `waiting` = wartet, ein Merge wäre zulässig. */
export function fakeCandidate(sessionId: string, projectPath: string, workdir: string, waiting: boolean): MainSyncCandidate {
  return { sessionId, projectPath, workdir, waiting };
}

/** Zählbarer Fetch + ein Fake-Worktree, an dem measure/dryRun echte Ergebnisse liefern. */
export function countingFetch(counter: { calls: number }, repo: string, impl?: (p: string, b: string, t: number) => Promise<void>) {
  return async (projectPath: string, branch: string, timeoutSec: number) => {
    counter.calls += 1;
    if (impl) await impl(projectPath, branch, timeoutSec);
    else await execFileAsync("git", ["-C", repo, "fetch", "-q", "origin", `+refs/heads/${branch}:refs/remotes/origin/${branch}`]);
  };
}

export function idleAdapter(): Adapter {
  return {
    id: "idle",
    version: "0.0.1",
    capabilities: () => ({ reasoning: false, tools: false, cost: false, steer: true, usage: false, nativeDiscovery: "none", nativeResume: "none", features: basicFeatures({ followUp: true, interrupt: true }) }),
    async start(_spec, ctx) {
      await ctx.spawnWorker(["sh", "-c", "true"]);
      return { sessionId: ctx.sessionId };
    },
    async steer() {
      return { ok: true };
    },
    async status() {
      return { state: "healthy" as const };
    },
    async stop() {},
  };
}
