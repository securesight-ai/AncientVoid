import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Adapter, MainSyncSettings } from "@ancientvoid/contracts";
import { basicFeatures, MAIN_SYNC_DEFAULTS } from "@ancientvoid/contracts";
import type { MainSyncCandidate } from "../../../src/features/workspace/index.ts";

export const execFileAsync = promisify(execFile);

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

export async function advanceOrigin(origin: string, base: string, name: string, message: string, file?: string): Promise<void> {
  const other = join(base, `${name}-other`);
  await execFileAsync("git", ["clone", "-q", origin, other]);
  await execFileAsync("git", ["-C", other, "config", "user.email", "other@ancientvoid.local"]);
  await execFileAsync("git", ["-C", other, "config", "user.name", "ancientvoid other"]);
  await commit(other, message, file ?? `${message}.txt`);
  await execFileAsync("git", ["-C", other, "push", "-q", "origin", "main"]);
  await rm(other, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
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
