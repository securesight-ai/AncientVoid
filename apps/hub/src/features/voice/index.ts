/**
 * EPIC-P101 T101.27 — Feature voice (Presentation-Strangler; D4).
 */
import type { FastifyInstance } from "fastify";
import type { RouteContext } from "../../route-context.ts";
import { registerSttStreamRoutes } from "./presentation/stt-stream.ts";
import { registerSttRoutes } from "./presentation/stt.routes.ts";
import { registerTtsRoutes } from "./presentation/tts.routes.ts";

export interface VoiceDeps {
  readonly featureName: "voice";
}

export interface VoiceFeature {
  registerRoutes(app: FastifyInstance, ctx: RouteContext): void;
}

export function createVoiceFeature(deps: VoiceDeps): VoiceFeature {
  void deps;
  return {
    registerRoutes(app, ctx) {
      registerSttStreamRoutes(app, ctx as never);
      registerSttRoutes(app, ctx as never);
      registerTtsRoutes(app, ctx as never);
    },
  };
}
