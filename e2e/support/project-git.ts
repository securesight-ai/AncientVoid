import { execFileSync } from "node:child_process";

/**
 * Git für ein Wegwerf-Projekt des E2E-Hubs (makeProject in hub.ts).
 *
 * BUG-0360: Ein Repo-Zeiger in der Umgebung — `GIT_DIR`, `GIT_WORK_TREE`, `GIT_INDEX_FILE` … —
 * lenkt jeden dieser Befehle auf das dort genannte Repo, statt auf das Projekt im Arbeitsverzeichnis.
 * So landeten die Test-Identität und die README in der Konfiguration und im Index des echten Repos,
 * aus dem der E2E-Lauf gestartet war; alle seine Worktrees teilen sich diese Datei, und seine
 * Commits trugen von da an `e2e <e2e@ancientvoid.local>`. Ein Wegwerf-Projekt braucht aus der
 * Git-Umgebung nichts, deshalb bekommt es keine dieser Variablen.
 */
export function projectGit(cwd: string, ...args: string[]): void {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (!key.startsWith("GIT_") && value !== undefined) env[key] = value;
  }
  execFileSync("git", args, { cwd, stdio: "ignore", env });
}
