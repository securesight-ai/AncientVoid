/**
 * EPIC-P112 T112.36: Hafen für Deployment-Identität (git + version.json) —
 * application/presentation kennen nur diesen Griff; infrastructure bindet node:*.
 */

export interface SystemIo {
  resolve(...parts: string[]): string;
  /** Repo-Root relativ zur Hub-Installation (wie bisher presentation/deployment). */
  defaultRepoRoot(): string;
  /** `git …` in cwd; null bei Fehler (kein git / kein Repo). */
  execGit(cwd: string, args: readonly string[]): string | null;
  readFileUtf8(path: string): string;
  now(): number;
}
