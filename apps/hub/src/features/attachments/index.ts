/**
 * EPIC-P101 T101.27 — Feature attachments (Presentation-Strangler; D4).
 */
import type { FastifyInstance } from "fastify";
import type { RouteContext } from "../../route-context.ts";
import { registerAttachmentRoutes } from "./presentation/attachments.routes.ts";
import { registerLocalFileRoutes } from "./presentation/local-files.routes.ts";

export interface AttachmentsDeps {
  readonly featureName: "attachments";
}

export interface AttachmentsFeature {
  registerRoutes(app: FastifyInstance, ctx: RouteContext): void;
}

export function createAttachmentsFeature(deps: AttachmentsDeps): AttachmentsFeature {
  void deps;
  return {
    registerRoutes(app, ctx) {
      registerAttachmentRoutes(app, ctx as never);
      registerLocalFileRoutes(app, ctx as never);
    },
  };
}
