/**
 * EPIC-P101 T101.27 — Feature release-notes (Presentation-Strangler; D4).
 */
import type { FastifyInstance } from "fastify";
import type { RouteContext } from "../../route-context.ts";
import { registerReleaseNotesRoutes } from "./presentation/release-notes.routes.ts";

export interface ReleaseNotesDeps {
  readonly featureName: "release-notes";
}

export interface ReleaseNotesFeature {
  registerRoutes(app: FastifyInstance, ctx: RouteContext): void;
}

export function createReleaseNotesFeature(deps: ReleaseNotesDeps): ReleaseNotesFeature {
  void deps;
  return {
    registerRoutes(app, ctx) {
      registerReleaseNotesRoutes(app, ctx as never);
    },
  };
}
