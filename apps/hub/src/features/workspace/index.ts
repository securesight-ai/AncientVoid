/**
 * EPIC-P106 T106.41 (PR 2/3) — Workspace-Feature: Projekte + Main-Sync.
 * Worktree/Checkout/Runtime folgen in PR 3/3. D4: genau ein Parameter, Felder Pflicht.
 */
import type { FastifyInstance } from "fastify";
import type { MainSyncSettingsApi, WorkspaceApi, WorkspaceProjectsApi } from "./application/api.ts";
import type { MainSyncSettingsService } from "./application/main-sync-settings.ts";
import {
  createProject,
  discoverProjects,
  ensureProjectDir,
  isProjectPathAllowed,
} from "./infrastructure/projects.ts";
import { registerMainSyncSettingsRoutes } from "./presentation/main-sync.routes.ts";
import { registerProjectCreateRoute } from "./presentation/project-create.routes.ts";
import { registerWorkspaceRoutes } from "./presentation/workspace.routes.ts";
import type { RouteContext } from "../../route-context.ts";

/** D4: Deps-Typ im selben File wie die Fabrik; mainSync null = Settings-Routen 501. */
export interface WorkspaceDeps {
  mainSync: MainSyncSettingsService | null;
}

export interface WorkspaceFeature {
  api: WorkspaceApi;
  registerProjectRoutes(app: FastifyInstance, ctx: RouteContext): void;
  registerMainSyncRoutes(app: FastifyInstance, ctx: RouteContext): void;
}

/** D4: genau ein Parameter. */
export function createWorkspaceFeature(deps: WorkspaceDeps): WorkspaceFeature {
  const projects: WorkspaceProjectsApi = {
    discoverProjects,
    isProjectPathAllowed,
    ensureProjectDir,
    createProject,
  };
  const mainSync: MainSyncSettingsApi | null = deps.mainSync;
  const api: WorkspaceApi = { ...projects, mainSync };
  return {
    api,
    registerProjectRoutes(app, ctx) {
      registerWorkspaceRoutes(app, ctx, projects);
      registerProjectCreateRoute(app, ctx, projects);
    },
    registerMainSyncRoutes(app, ctx) {
      registerMainSyncSettingsRoutes(app, ctx, mainSync);
    },
  };
}

export type { WorkspaceProjectsApi } from "./application/api.ts";
export type { MainSyncKV } from "./application/ports.ts";
export { MainSyncSettingsService } from "./application/main-sync-settings.ts";
export { MainSyncEngine, MAIN_SYNC_MERGE_MESSAGE } from "./infrastructure/main-sync-engine.ts";
export {
  MainSyncScheduler,
  type MainSyncCandidate,
  type MainSyncSchedulerNotice,
} from "./infrastructure/main-sync-scheduler.ts";
