import type { FastifyInstance, FastifyReply } from "fastify";
import { COMPONENT_POWER_KEY, HOST_METRIC_RANGES, type HostMetricsReport } from "@ancientvoid/contracts";
import { z } from "zod";
import type { HostMetricsReader, PeerResult } from "../application/reader.ts";

/**
 * EPIC-P81 (ADR-0117): Les-API der Host-Metriken. Das Zusammenführen mit den Peers
 * liegt in der application; hier nur Abfrage prüfen und Ergebnis in HTTP übersetzen.
 */
const Scope = z.object({ scope: z.enum(["local"]).optional() });
const HostQuery = Scope.extend({ id: z.string().min(1).max(130) });
const HistoryQuery = HostQuery.extend({ range: z.enum(HOST_METRIC_RANGES).default("24h"), key: z.string().min(1).max(200).default(COMPONENT_POWER_KEY) });

async function send<T>(reply: FastifyReply, result: PeerResult<T>): Promise<T | FastifyReply> {
  return result.ok ? result.value : reply.code(result.code).send({ error: result.error });
}

export function registerHostMetricsRoutes(app: FastifyInstance, reader: HostMetricsReader): void {
  app.get("/api/hostmetrics", async (req, reply): Promise<HostMetricsReport | FastifyReply> => {
    const q = Scope.safeParse(req.query);
    if (!q.success) return reply.code(400).send({ error: "invalid query" });
    return reader.report(q.data.scope);
  });

  app.get("/api/hostmetrics/host", async (req, reply) => {
    const q = HostQuery.safeParse(req.query);
    if (!q.success) return reply.code(400).send({ error: "invalid query" });
    return send(reply, await reader.detail(q.data.id, q.data.scope));
  });

  app.get("/api/hostmetrics/history", async (req, reply) => {
    const q = HistoryQuery.safeParse(req.query);
    if (!q.success) return reply.code(400).send({ error: "invalid query" });
    const { id, key, range, scope } = q.data;
    return send(reply, await reader.history(id, key, range, scope));
  });
}
