/**
 * EPIC-P106 T106.41 (PR 1/3) — Workspace-Feature, schmal: nur Projekte/Pfadprüfung.
 * Main-Sync und Worktree folgen in PR 2/3. D4: genau ein Parameter, Felder Pflicht.
 */
import type { FastifyInstance } from "fastify";
import type { WorkspaceProjectsApi } from "./application/api.ts";
import {
  createProject,
  discoverProjects,
  ensureProjectDir,
  isProjectPathAllowed,
} from "./infrastructure/projects.ts";
import { registerProjectCreateRoute } from "./presentation/project-create.routes.ts";
import { registerWorkspaceRoutes } from "./presentation/workspace.routes.ts";
import type { RouteContext } from "../../route-context.ts";

/** Teil 1 braucht noch keine Ports — Marker hält D4 (kein leeres Interface). */
export interface WorkspaceDeps {
  readonly phase: "projects";
}

export interface WorkspaceFeature {
  api: WorkspaceProjectsApi;
  /** Projekt-Liste und Anlegen; Main-Sync/Proxy bleiben bis PR 2/3 in routes.ts. */
  registerProjectRoutes(app: FastifyInstance, ctx: RouteContext): void;
}

/** D4: genau ein Parameter. */
export function createWorkspaceFeature(_deps: WorkspaceDeps): WorkspaceFeature {
  const api: WorkspaceProjectsApi = {
    discoverProjects,
    isProjectPathAllowed,
    ensureProjectDir,
    createProject,
  };
  return {
    api,
    registerProjectRoutes(app, ctx) {
      registerWorkspaceRoutes(app, ctx, api);
      registerProjectCreateRoute(app, ctx, api);
    },
  };
}

export type { WorkspaceProjectsApi } from "./application/api.ts";
