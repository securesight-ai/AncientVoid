/**
 * EPIC-P101 T101.27 — Feature diagnostics (Presentation-Strangler; D4).
 */
import type { FastifyInstance } from "fastify";
import type { RouteContext } from "../../route-context.ts";
import { registerClientReportRoutes } from "./presentation/client-report.routes.ts";

export interface DiagnosticsDeps {
  readonly featureName: "diagnostics";
}

export interface DiagnosticsFeature {
  registerRoutes(app: FastifyInstance, ctx: RouteContext): void;
}

export function createDiagnosticsFeature(deps: DiagnosticsDeps): DiagnosticsFeature {
  void deps;
  return {
    registerRoutes(app, ctx) {
      registerClientReportRoutes(app, ctx as never);
    },
  };
}
