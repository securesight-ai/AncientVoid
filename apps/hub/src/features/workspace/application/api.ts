/**
 * EPIC-P106 T106.41 (PR 1/3): öffentliche Typen der Projekt-/Pfadfläche.
 * presentation importiert nur von hier, nie von infrastructure.
 */
import type { ProjectPathGuard } from "../../../platform/project-target.ts";

export interface DiscoveredProject {
  path: string;
  name: string;
  branch: string | null;
  isGit: boolean;
}

export interface ProjectDiscoveryResult {
  projects: DiscoveredProject[];
  warnings: string[];
}

export interface CreateProjectResult {
  created: boolean;
  project: DiscoveredProject;
  warning?: string;
}

export interface WorkspaceProjectsApi {
  discoverProjects(roots: readonly string[]): Promise<ProjectDiscoveryResult>;
  isProjectPathAllowed: ProjectPathGuard;
  ensureProjectDir(projectPath: string, roots: readonly string[]): Promise<{ created: boolean; path: string }>;
  createProject(
    roots: readonly string[],
    name: string,
    init: { git: (args: string[], cwd: string) => Promise<{ code: number; stderr: string }> },
  ): Promise<CreateProjectResult>;
}
