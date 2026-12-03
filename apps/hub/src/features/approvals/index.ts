/**
 * EPIC-P101 T101.27 — Feature approvals (Presentation-Strangler; D4).
 */
import type { FastifyInstance } from "fastify";
import type { RouteContext } from "../../route-context.ts";
import { registerApprovalsRoutes } from "./presentation/approvals.routes.ts";

export interface ApprovalsDeps {
  readonly featureName: "approvals";
}

export interface ApprovalsFeature {
  registerRoutes(app: FastifyInstance, ctx: RouteContext): void;
}

export function createApprovalsFeature(deps: ApprovalsDeps): ApprovalsFeature {
  void deps;
  return {
    registerRoutes(app, ctx) {
      registerApprovalsRoutes(app, ctx as never);
    },
  };
}
