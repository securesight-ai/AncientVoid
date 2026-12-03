/**
 * EPIC-P101 T101.27 — Feature browser (Presentation-Strangler; D4).
 */
import type { FastifyInstance } from "fastify";
import type { RouteContext } from "../../route-context.ts";
import { registerBrowserRoutes } from "./presentation/browser.routes.ts";

export interface BrowserDeps {
  readonly featureName: "browser";
}

export interface BrowserFeature {
  registerRoutes(app: FastifyInstance, ctx: RouteContext): void;
}

export function createBrowserFeature(deps: BrowserDeps): BrowserFeature {
  void deps;
  return {
    registerRoutes(app, ctx) {
      registerBrowserRoutes(app, ctx as never);
    },
  };
}
