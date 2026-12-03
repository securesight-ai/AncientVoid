/**
 * EPIC-P101 T101.27 — Feature terminal (Presentation-Strangler; D4).
 */
import type { FastifyInstance } from "fastify";
import type { RouteContext } from "../../route-context.ts";
import { registerTerminalRoutes } from "./presentation/terminal.routes.ts";

export interface TerminalDeps {
  readonly featureName: "terminal";
}

export interface TerminalFeature {
  registerRoutes(app: FastifyInstance, ctx: RouteContext): void;
}

export function createTerminalFeature(deps: TerminalDeps): TerminalFeature {
  void deps;
  return {
    registerRoutes(app, ctx) {
      registerTerminalRoutes(app, ctx as never);
    },
  };
}
