import type { FastifyInstance } from "fastify";
import { accessPath } from "@ancientvoid/contracts";
import type { RouteContext } from "../../route-context.ts";

/** EPIC-P97: where secrets are entered and which names exist — never a value. */
export function registerAccessRoutes(app: FastifyInstance, { deps: { access } }: RouteContext): void {
  app.get(accessPath, async (_req, reply) => {
    if (!access) return reply.code(501).send({ error: "secrets file not configured" });
    return access.state();
  });
}
