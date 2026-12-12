/**
 * EPIC-P106 T106.41 (PR 3/3) — Workspace-Feature: Projekte, Main-Sync, Worktree/Checkout/Runtime.
 * D4: genau ein Parameter, Felder Pflicht. index exportiert nur Composition-Bedarf.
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
import type { WorkspaceRouteDeps } from "./presentation/route-deps.ts";

/** D4: Deps-Typ im selben File wie die Fabrik; mainSync null = Settings-Routen 501. */
export interface WorkspaceDeps {
  mainSync: MainSyncSettingsService | null;
}

export interface WorkspaceFeature {
  api: WorkspaceApi;
  registerProjectRoutes(app: FastifyInstance, ctx: WorkspaceRouteDeps): void;
  registerMainSyncRoutes(app: FastifyInstance, ctx: WorkspaceRouteDeps): void;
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
export { projectTarget } from "./presentation/project-target.ts";
export type { MainSyncKV } from "./application/ports.ts";
export { MainSyncSettingsService } from "./application/main-sync-settings.ts";
export { MainSyncEngine, MAIN_SYNC_MERGE_MESSAGE } from "./application/main-sync-engine.ts";
export {
  MainSyncScheduler,
  type MainSyncCandidate,
  type MainSyncSchedulerNotice,
} from "./application/main-sync-scheduler.ts";
export {
  resolveMainBranch,
  fetchMainBranch,
  classifyFetchError,
  originRemoteUrl,
} from "./application/main-sync-git.ts";
export { WorktreeManager } from "./infrastructure/worktree.ts";
export {
  canonicalCheckout,
  checkoutState,
  CheckoutLeaseStore,
  CheckoutUnusableError,
} from "./application/checkout.ts";
export { resolveManifest } from "./application/manifest-resolver.ts";
export { ManifestApprovalStore } from "./application/manifest-approval.ts";
export { gateManifest } from "./domain/gate-manifest.ts";
export { foldWorkspaceState } from "./domain/fold-workspace-state.ts";
export { WorkspaceRuntime } from "./application/workspace-runtime.ts";
export { ServiceSupervisor } from "./application/workspace-services.ts";
export { pruneWorktrees, scanWorktrees } from "./infrastructure/worktree-hygiene.ts";
