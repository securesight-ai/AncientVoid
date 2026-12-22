import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { StatisticsService } from "../application/statistics-report.ts";

/**
 * EPIC-P56 T56.3: Les-API der Statistik-Seite — nur Aggregate aus dem
 * Rollup-Cache, nie Journals (ADR-0079). Der Schnitt ist Query, die Antwort
 * validiert der Contract `StatisticsReport` (Schema-Tests in contracts).
 *
 * T106.67: schmales Deps-Interface statt RouteContext (P112 N5).
 */
const Query = z.object({
  project: z.string().min(1).optional(),
  host: z.string().min(1).optional(),
  harness: z.string().min(1).optional(),
  since: z.iso.datetime().optional(),
  until: z.iso.datetime().optional(),
}).strict();

/** Ports der Statistik-Routen — nur der Rollup-Dienst. */
export interface StatisticsRouteDeps {
  statistics: StatisticsService | undefined;
}

export function registerStatisticsRoutes(app: FastifyInstance, { statistics }: StatisticsRouteDeps): void {
  app.get("/api/statistics", async (req, reply) => {
    if (!statistics) return reply.code(501).send({ error: "Statistiken nicht eingerichtet — dieser Hub führt keinen Rollup." });
    const parsed = Query.safeParse(req.query);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Statistik-Schnitt ungültig", issues: parsed.error.issues.slice(0, 5) });
    }
    const { project, host, harness, since, until } = parsed.data;
    return statistics.report({
      ...(project !== undefined ? { project } : {}),
      ...(host !== undefined ? { hostId: host } : {}),
      ...(harness !== undefined ? { harness } : {}),
      ...(since !== undefined ? { since } : {}),
      ...(until !== undefined ? { until } : {}),
    });
  });
}
