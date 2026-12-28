import { existsSync } from "node:fs";
import { join } from "node:path";

/**
 * Chat-Fassade WP1 — Infrastruktur: liegt in diesem Ordner `.git`?
 *
 * Reicht für die Boot-Prüfung des Chat-Projekts (Worktree braucht ein Git-Repo). Ordner
 * ohne Git bekommen keinen Chat; die klassische Oberfläche darf sie weiterhin direkt
 * benutzen (ADR-0081).
 */
export function isGitRepo(path: string): boolean {
  return existsSync(join(path, ".git"));
}
