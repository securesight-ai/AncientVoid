/**
 * EPIC-P101 T101.27 — Feature desktop (Presentation-Strangler; D4).
 */
import type { FastifyInstance } from "fastify";
import type { RouteContext } from "../../route-context.ts";
import { registerDesktopRoutes } from "./presentation/desktop.routes.ts";

export interface DesktopDeps {
  readonly featureName: "desktop";
}

export interface DesktopFeature {
  registerRoutes(app: FastifyInstance, ctx: RouteContext): void;
}

export function createDesktopFeature(deps: DesktopDeps): DesktopFeature {
  void deps;
  return {
    registerRoutes(app, ctx) {
      registerDesktopRoutes(app, ctx as never);
    },
  };
}
