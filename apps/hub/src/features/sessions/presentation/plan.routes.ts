import { CheckpointReport, PlanReport, PlanTick } from "@ancientvoid/contracts";
import type { FastifyInstance } from "fastify";
import type { SessionsApi } from "../application/api.ts";

/** ADR-0174: Plan und Checkpoint melden — Mensch, Fleet oder die Session selbst mit ihrem Melde-Zugang (ADR-0164). */
export function registerPlanRoutes(app: FastifyInstance, api: SessionsApi): void {
  app.post("/api/sessions/:id/plan", async (req, reply) => {
    const report = PlanReport.or(PlanTick).safeParse(req.body);
    if (!report.success) return reply.code(400).send({ error: "invalid plan", issues: report.error.issues });
    const ack = await api.reportPlan((req.params as { id: string }).id, report.data);
    return reply.code(ack.ok ? 200 : 422).send(ack);
  });
  app.post("/api/sessions/:id/checkpoint", async (req, reply) => {
    const report = CheckpointReport.safeParse(req.body);
    if (!report.success) return reply.code(400).send({ error: "invalid checkpoint", issues: report.error.issues });
    const ack = await api.reportCheckpoint((req.params as { id: string }).id, report.data);
    return reply.code(ack.ok ? 200 : 422).send(ack);
  });
}
