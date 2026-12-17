import type { FastifyInstance } from "fastify";
import type { NetzReader } from "../application/state.ts";

/**
 * EPIC-P110 (ADR-0154): Les-Route des Netz-Zustands. Die Bewertung liegt in der application;
 * hier nur der Weg dorthin. Policy: GET ist `read`.
 */
export function registerNetzRoutes(app: FastifyInstance, reader: NetzReader): void {
  app.get("/api/netz/state", async () => reader.report());
}
