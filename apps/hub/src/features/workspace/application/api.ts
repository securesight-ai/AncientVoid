/**
 * EPIC-P106 T106.41: öffentliche Typen der Workspace-Fläche (Projekte + Main-Sync).
 * presentation importiert nur von hier, nie von infrastructure.
 */
import type { MainSyncProjectOverride, MainSyncSettings, MainSyncReadFallback } from "@ancientvoid/contracts";

/** Pfadprüfung (AC-P1.5-5) — `isProjectPathAllowed` aus infrastructure erfüllt sie. */
export type ProjectPathGuard = (projectPath: string, roots: readonly string[]) => Promise<boolean>;

export interface DiscoveredProject {
  path: string;
  name: string;
  branch: string | null;
  isGit: boolean;
  /** BUG-0388: linked Git-Worktree (`.git` ist eine Datei). */
  isWorktree: boolean;
  /** Pfad des Haupt-Checkouts — nur wenn der ebenfalls in derselben Liste entdeckt ist. */
  worktreeOf: string | null;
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
  /** `ignore`: Ordnernamen (exakt oder \`präfix*\`), die nicht erscheinen — leere Liste = alles. */
  discoverProjects(roots: readonly string[], ignore?: readonly string[]): Promise<ProjectDiscoveryResult>;
  isProjectPathAllowed: ProjectPathGuard;
  ensureProjectDir(projectPath: string, roots: readonly string[]): Promise<{ created: boolean; path: string }>;
  createProject(
    roots: readonly string[],
    name: string,
    init?: { git: (args: string[], cwd: string) => Promise<{ code: number; stderr: string }> },
  ): Promise<CreateProjectResult>;
}

/** Einstellungen für GET/PUT /api/settings/main-sync — Facadenform ohne Klasse. */
export interface MainSyncSettingsApi {
  global(): { value: MainSyncSettings; fallback: MainSyncReadFallback };
  setGlobal(value: MainSyncSettings): void;
  overrides(): { value: Record<string, MainSyncProjectOverride>; fallback: MainSyncReadFallback };
  setOverrides(map: Record<string, MainSyncProjectOverride>): void;
  overrideFor(projectPath: string): MainSyncProjectOverride;
  effective(projectPath: string): MainSyncSettings;
  resolver(): (projectPath: string) => MainSyncSettings;
}

export interface WorkspaceApi extends WorkspaceProjectsApi {
  /** null → Settings-Routen antworten 501. */
  mainSync: MainSyncSettingsApi | null;
}
