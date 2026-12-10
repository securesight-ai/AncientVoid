import type { FastifyInstance } from "fastify";
import { accessInventoryPath, accessPath, accessScanPath } from "@ancientvoid/contracts";
import type { AccessInventorySource, AccessStateSource } from "../application/ports.ts";

/** Without the file or the watch, its routes answer 501. */
export interface AccessRouteDeps {
  file: AccessStateSource | null;
  watch: AccessInventorySource | null;
}

/** EPIC-P97: where secrets are entered and which names exist — never a value. */
export function registerAccessRoutes(app: FastifyInstance, { file, watch }: AccessRouteDeps): void {
  app.get(accessPath, async (_req, reply) => {
    if (!file) return reply.code(501).send({ error: "secrets file not configured" });
    return file.state();
  });

  // T97.4: what the watch found on this machine; the POST runs it right away.
  app.get(accessInventoryPath, async (_req, reply) => {
    if (!watch) return reply.code(501).send({ error: "access watch is off" });
    return watch.inventory();
  });
  app.post(accessScanPath, async (_req, reply) => {
    if (!watch) return reply.code(501).send({ error: "access watch is off" });
    await watch.run();
    return watch.inventory();
  });
}
