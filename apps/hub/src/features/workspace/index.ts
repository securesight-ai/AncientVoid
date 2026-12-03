/**
 * EPIC-P101 T101.27 — Feature workspace (Presentation-Strangler; D4).
 */
import type { FastifyInstance } from "fastify";
import type { RouteContext } from "../../route-context.ts";
import { registerMainSyncSettingsRoutes } from "./presentation/main-sync.routes.ts";
import { registerProjectCreateRoute } from "./presentation/project-create.routes.ts";
import { registerWorkspaceProxyRoutes } from "./presentation/workspace-proxy.ts";
import { registerWorkspaceRoutes } from "./presentation/workspace.routes.ts";

export interface WorkspaceDeps {
  readonly featureName: "workspace";
}

export interface WorkspaceFeature {
  registerRoutes(app: FastifyInstance, ctx: RouteContext): void;
}

export function createWorkspaceFeature(deps: WorkspaceDeps): WorkspaceFeature {
  void deps;
  return {
    registerRoutes(app, ctx) {
      registerMainSyncSettingsRoutes(app, ctx as never);
      registerProjectCreateRoute(app, ctx as never);
      registerWorkspaceProxyRoutes(app, ctx as never);
      registerWorkspaceRoutes(app, ctx as never);
    },
  };
}
