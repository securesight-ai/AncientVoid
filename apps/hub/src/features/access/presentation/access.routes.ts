import type { FastifyInstance } from "fastify";
import { accessInventoryPath, accessPath, accessScanPath } from "@ancientvoid/contracts";
import type { RouteContext } from "../../../route-context.ts";

/** EPIC-P97: where secrets are entered and which names exist — never a value. */
export function registerAccessRoutes(app: FastifyInstance, { deps: { access, accessWatch } }: RouteContext): void {
  app.get(accessPath, async (_req, reply) => {
    if (!access) return reply.code(501).send({ error: "secrets file not configured" });
    return access.state();
  });

  // T97.4: what the watch found on this machine; the POST runs it right away.
  app.get(accessInventoryPath, async (_req, reply) => {
    if (!accessWatch) return reply.code(501).send({ error: "access watch is off" });
    return accessWatch.inventory();
  });
  app.post(accessScanPath, async (_req, reply) => {
    if (!accessWatch) return reply.code(501).send({ error: "access watch is off" });
    await accessWatch.run();
    return accessWatch.inventory();
  });
}
