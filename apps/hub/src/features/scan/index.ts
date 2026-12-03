/**
 * EPIC-P101 T101.27 — Feature scan (Presentation-Strangler; D4).
 */
import type { FastifyInstance } from "fastify";
import type { RouteContext } from "../../route-context.ts";
import { registerScanRoutes } from "./presentation/scan.routes.ts";

export interface ScanDeps {
  readonly featureName: "scan";
}

export interface ScanFeature {
  registerRoutes(app: FastifyInstance, ctx: RouteContext): void;
}

export function createScanFeature(deps: ScanDeps): ScanFeature {
  void deps;
  return {
    registerRoutes(app, ctx) {
      registerScanRoutes(app, ctx as never);
    },
  };
}
