import type { FastifyInstance } from "fastify";
import type { AiMetricsReport } from "@ancientvoid/contracts";

/**
 * EPIC-P59 (ADR-0078): Les-API für die Metrik-Seite — REST, keine
 * EventBus-Payloads (K5). Den Report baut die application; ohne Sampler ist
 * die Quelle-Liste leer statt still mit Nullen gefüllt.
 */
export function registerAiMetricsRoutes(app: FastifyInstance, report: () => Promise<AiMetricsReport>): void {
  app.get("/api/aimetrics", async (): Promise<AiMetricsReport> => report());
}
