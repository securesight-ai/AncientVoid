import type { FastifyInstance } from "fastify";
import type { NetzDiensteReader } from "../application/dienste.ts";
import type { NetzReader } from "../application/state.ts";

/**
 * EPIC-P110 (ADR-0154, ADR-0173): Les-Routen des Netz-Cockpits. Die Bewertung liegt in der application;
 * hier nur der Weg dorthin. Policy: GET ist `read`.
 */
export function registerNetzRoutes(app: FastifyInstance, reader: NetzReader, dienste: NetzDiensteReader): void {
  app.get("/api/netz/state", async () => reader.report());
  app.get("/api/netz/dienste", async () => dienste.report());
}
