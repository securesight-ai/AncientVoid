import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { MainSyncSettings } from "@ancientvoid/contracts";

const execFileAsync = promisify(execFile);

/**
 * EPIC-P67 / ADR-0088: Git-Operationen des Main-Sync für den Scheduler.
 * currentGitBranch/classifyFetchError bleiben bis PR3 in der Core-Kopie (worktree).
 */

/** Hauptbranch: Einstellungs-Override, sonst `origin/HEAD`, sonst `main` (EPIC-P67 §3.2). */
export async function resolveMainBranch(projectPath: string, settings: Pick<MainSyncSettings, "defaultBranch">): Promise<string> {
  if (settings.defaultBranch.trim() !== "") return settings.defaultBranch.trim();
  const { stdout } = await execFileAsync("git", ["-C", projectPath, "symbolic-ref", "--short", "refs/remotes/origin/HEAD"]).catch(() => ({ stdout: "" }));
  const resolved = stdout.trim();
  // symbolic-ref liefert "origin/main" — der Branchname ist alles nach dem ersten Slash.
  return resolved === "" || !resolved.includes("/") ? "main" : resolved.slice(resolved.indexOf("/") + 1);
}

/** Ein Fetch, hart begrenzt — nie interaktiv, nie ohne Zeitlimit (Premortem 1). Explizite Refspec: der Tracking-Ref bewegt sich auch bei Force-Push. */
export async function fetchMainBranch(projectPath: string, branch: string, timeoutSec: number): Promise<void> {
  await execFileAsync(
    "git",
    ["-C", projectPath, "fetch", "--no-tags", "origin", `+refs/heads/${branch}:refs/remotes/origin/${branch}`],
    {
      timeout: timeoutSec * 1000,
      killSignal: "SIGKILL",
      env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
    },
  );
}

/**
 * `origin`-Fern des Projekts, null wenn gar kein Fern konfiguriert ist
 * (BUG-0260). „Kein Fern“ ist eine benannte Lage, kein Fehler: Main-Sync ist
 * dann nicht moeglich, und das darf weder Fetch-Versuche noch Fehler-Events
 * erzeugen. Stufe 1 (`worktree.ts`) behandelt es so — Check und Scheduler
 * mussten nachziehen.
 */
export async function originRemoteUrl(projectPath: string): Promise<string | null> {
  const { stdout } = await execFileAsync("git", ["-C", projectPath, "remote", "get-url", "origin"]).catch(() => ({ stdout: "" }));
  return stdout.trim() || null;
}
