/**
 * EPIC-P101 T101.27 — Feature commands (Presentation-Strangler; D4).
 */
import type { FastifyInstance } from "fastify";
import type { RouteContext } from "../../route-context.ts";
import { registerCommandRoutes } from "./presentation/commands.routes.ts";

export interface CommandsDeps {
  readonly featureName: "commands";
}

export interface CommandsFeature {
  registerRoutes(app: FastifyInstance, ctx: RouteContext): void;
}

export function createCommandsFeature(deps: CommandsDeps): CommandsFeature {
  void deps;
  return {
    registerRoutes(app, ctx) {
      registerCommandRoutes(app, ctx as never);
    },
  };
}
