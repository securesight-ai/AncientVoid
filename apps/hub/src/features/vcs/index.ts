/**
 * EPIC-P106 T106.7 — VCS-Feature (ADR-0138, ADR-0146): D4, genau ein Parameter, Felder Pflicht.
 * EPIC-P112 T112.58: Deps-Felder in der Fabrik gelesen (N10/D4b).
 */
import type { FastifyInstance } from "fastify";
import type { VcsApi, VcsOrigins } from "./application/ports.ts";
import { listVcsSurfaces } from "./application/surfaces.ts";
import { registerVcsRoutes, type VcsRouteDeps } from "./presentation/vcs.routes.ts";

export interface VcsDeps {
  isGitWorkTree(root: string): Promise<boolean>;
  origins: VcsOrigins;
}

export interface VcsFeature {
  api: VcsApi;
  registerRoutes(app: FastifyInstance, deps: VcsRouteDeps): void;
}

/** D4: genau ein Parameter. */
export function createVcsFeature(deps: VcsDeps): VcsFeature {
  const isGitWorkTree = deps.isGitWorkTree;
  const origins = deps.origins;
  const api: VcsApi = { list: (input) => listVcsSurfaces({ isGitWorkTree, origins }, input) };
  return {
    api,
    registerRoutes(app, routeDeps) {
      registerVcsRoutes(app, routeDeps, api);
    },
  };
}

export type { VcsOrigins, VcsSurfacesInput } from "./application/ports.ts";
