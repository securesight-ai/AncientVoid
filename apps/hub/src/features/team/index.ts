/**
 * EPIC-P101 T101.27 — Feature team (Presentation-Strangler; D4).
 */
import type { FastifyInstance } from "fastify";
import type { RouteContext } from "../../route-context.ts";
import { registerTeamPairingRoutes } from "./presentation/team.routes.ts";

export interface TeamDeps {
  readonly featureName: "team";
}

export interface TeamFeature {
  registerRoutes(app: FastifyInstance, ctx: RouteContext): void;
}

export function createTeamFeature(deps: TeamDeps): TeamFeature {
  void deps;
  return {
    registerRoutes(app, ctx) {
      registerTeamPairingRoutes(app, ctx as never);
    },
  };
}
