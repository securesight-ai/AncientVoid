import { join } from "node:path";
import { searchIo } from "./io-defaults.ts";
import type { SearchIo } from "./ports.ts";

// EPIC-P106 T106.31 (Regel 7): Strukturkopie aus dem noch in `core` liegenden workspace-Modul —
// das Feature darf nicht dorthin importieren; bis zur workspace-Migration gilt der Doppelpfad.
// EPIC-P112 T112.23: Datei-I/O hinter SearchIo.

/**
 * T1.5-4: project auto-discovery. A "project" is any immediate
 * subdirectory (depth 1, no recursion) of a configured `projectRoots`
 * entry that contains a `.git` (dir for a normal clone, file for a git
 * worktree — `stat` doesn't care which).
 */
interface DiscoveredProject {
  /** Absolute path — this is exactly what SessionSpec.project expects, no
   * separate opaque id/lookup layer (unlike ADR-0001's swarm
   * allowlist_key, which solves a different transport's problem). */
  path: string;
  name: string;
  /** Best-effort from .git/HEAD; null for a detached HEAD or unreadable .git. */
  branch: string | null;
  /** BUG-0172: false = Ordner ohne `.git`. Er wird trotzdem angeboten, weil
   * lokales Arbeiten ohne Git kein Umweg über `git init` sein darf. */
  isGit: boolean;
}

interface ProjectDiscoveryResult {
  projects: DiscoveredProject[];
  /** One entry per root that doesn't exist or isn't readable — never a
   * silent empty result (BUG-0009's lesson: a misconfigured path fails
   * loud, not quiet). */
  warnings: string[];
}

async function readBranch(projectPath: string, io: SearchIo): Promise<string | null> {
  try {
    const head = await io.readFileUtf8(join(projectPath, ".git", "HEAD"));
    const match = head.trim().match(/^ref:\s*refs\/heads\/(.+)$/);
    return match ? match[1]! : null;
  } catch {
    return null;
  }
}

export async function discoverProjects(
  roots: readonly string[],
  io: SearchIo = searchIo(),
): Promise<ProjectDiscoveryResult> {
  const projects: DiscoveredProject[] = [];
  const warnings: string[] = [];

  for (const root of roots) {
    let entries;
    try {
      entries = await io.readdir(root);
    } catch (err) {
      warnings.push(`projectRoots entry "${root}" is not readable: ${err instanceof Error ? err.message : String(err)}`);
      continue;
    }
    for (const entry of entries) {
      if (entry.name.startsWith(".")) continue;
      const full = join(root, entry.name);
      // Absicht (BUG-0172): auch Ordner ohne `.git` werden angeboten. Vorher galten
      // sie als „kein Projekt“ — lokal ohne Git zu arbeiten war damit nicht auffindbar.
      // Symlinks bleiben draußen (Dirent folgt nicht): depth 1, keine Ausgange.
      if (!entry.isDirectory()) continue;
      const hasGit = (await io.stat(join(full, ".git"))) !== null;
      projects.push({ path: full, name: entry.name, branch: hasGit ? await readBranch(full, io) : null, isGit: hasGit });
    }
  }
  // Git-Repos zuerst: sie haben eine Branch-Anzeige und sind die vertraute Auswahl.
  projects.sort((a, b) => Number(b.isGit) - Number(a.isGit) || a.name.localeCompare(b.name));
  // K5-atem: eine Wurzel wie das Home-Verzeichnis kann tausende Ordner haben. Die
  // Liste wird gekürzt, aber der Hinweis macht es sichtbar — nie still schweigen.
  const CAP = 200;
  if (projects.length > CAP) {
    warnings.push(`Projektliste auf die ersten ${CAP} Einträge gekürzt (${projects.length} Ordner gefunden) — engere projectRoots setzen`);
    projects.length = CAP;
  }
  return { projects, warnings };
}
