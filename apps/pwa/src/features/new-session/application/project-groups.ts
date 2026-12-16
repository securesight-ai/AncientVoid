import type { NewSessionProject } from "./ports.ts";

/** BUG-0388: eine Zeile der Projektauswahl — Haupt-Checkout plus seiner Worktrees als Varianten. */
export interface ProjectGroup {
  main: NewSessionProject;
  worktrees: NewSessionProject[];
  /** Worktree, dessen Haupt-Checkout nicht in der Liste steht: bleibt oben, aber gekennzeichnet. */
  worktree: boolean;
}

export function groupProjects(projects: readonly NewSessionProject[]): ProjectGroup[] {
  const paths = new Set(projects.map((p) => p.path));
  const groups = new Map<string, ProjectGroup>();
  for (const p of projects) {
    if (p.isWorktree && p.worktreeOf && paths.has(p.worktreeOf)) continue;
    groups.set(p.path, { main: p, worktrees: [], worktree: p.isWorktree === true });
  }
  for (const p of projects) {
    if (p.isWorktree && p.worktreeOf) groups.get(p.worktreeOf)?.worktrees.push(p);
  }
  return [...groups.values()];
}

/** Optionstext eines Eintrags: Name, dazu der Branch, wenn es einer ist. */
export function projectLabel(project: NewSessionProject): string {
  return `${project.name}${project.branch ? ` (${project.branch})` : ""}`;
}
