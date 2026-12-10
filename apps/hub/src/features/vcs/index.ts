/**
 * EPIC-P106 T106.7 — VCS-Feature (ADR-0138, ADR-0146): D4, genau ein Parameter, Felder Pflicht.
 */
import type { FastifyInstance } from "fastify";
import type { RouteContext } from "../../route-context.ts";
import type { ProjectPathGuard } from "../../platform/project-target.ts";
import type { VcsApi, VcsOrigins } from "./application/ports.ts";
import { listVcsSurfaces } from "./application/surfaces.ts";
import { registerVcsRoutes } from "./presentation/vcs.routes.ts";

export interface VcsDeps {
  isGitWorkTree(root: string): Promise<boolean>;
  origins: VcsOrigins;
  /** EPIC-P106 T106.41: Pfadprüfung aus workspace, gebunden in composition. */
  isProjectPathAllowed: ProjectPathGuard;
}

export interface VcsFeature {
  api: VcsApi;
  registerRoutes(app: FastifyInstance, ctx: RouteContext): void;
}

/** D4: genau ein Parameter. */
export function createVcsFeature(deps: VcsDeps): VcsFeature {
  const api: VcsApi = { list: (input) => listVcsSurfaces(deps, input) };
  return {
    api,
    registerRoutes(app, ctx) {
      registerVcsRoutes(app, ctx, api, deps.isProjectPathAllowed);
    },
  };
}

export type { VcsOrigins, VcsSurfacesInput } from "./application/ports.ts";
