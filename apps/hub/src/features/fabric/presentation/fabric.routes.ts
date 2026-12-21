import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { FabricProjectIntent } from "@ancientvoid/contracts";
import type { FabricApi, FabricCreateCode } from "../application/api.ts";

/**
 * EPIC-P96 T96.11 / AC-P96-11: Fabric-Projekt-DAG, Status, Budget, Evidence,
 * Blocker, Soft-Stop/Resume/Cancel. Capture-/Sync-Status ist Teil der View.
 * T106.55: Dienst kommt aus der Feature-Fabrik, nicht aus Route-Deps.
 */
const CREATE_STATUS: Record<FabricCreateCode, number> = {
  fabric_off: 503,
  project_not_allowed: 403,
  base_unresolved: 422,
  plan_invalid: 422,
  key_conflict: 409,
};
/** Idempotency-Key: druckbar, 8–128 Zeichen. */
const KEY = /^[\x21-\x7e]{8,128}$/;

export function registerFabricRoutes(app: FastifyInstance, service: FabricApi | null): void {
  app.get("/api/fabric/projects", async (_req, reply) => {
    if (!service) return reply.code(501).send({ error: "Fabric ist auf diesem Hub nicht eingerichtet." });
    return { projects: service.list() };
  });

  // T96.14 S2: Anlegen. Der Client liefert nie baseSha/ID/policyRef (Schema lehnt ab); Recht `fabric.create` nur Mensch.
  app.post("/api/fabric/projects", async (req: FastifyRequest, reply: FastifyReply) => {
    if (!service?.create) return reply.code(501).send({ error: "Fabric ist auf diesem Hub nicht eingerichtet." });
    const key = req.headers["idempotency-key"];
    if (typeof key !== "string" || !KEY.test(key)) {
      return reply.code(400).send({ error: "Header Idempotency-Key fehlt oder ist ungültig (8–128 druckbare Zeichen)." });
    }
    const parsed = FabricProjectIntent.safeParse(req.body);
    if (!parsed.success) {
      const issues = parsed.error.issues.slice(0, 5).map((i) => `${i.path.join(".") || "(Auftrag)"}: ${i.message}`.slice(0, 200));
      return reply.code(422).send({ error: "Auftrag ungültig.", code: "schema", issues });
    }
    const result = await service.create({ intent: parsed.data, idempotencyKey: key, at: new Date().toISOString() });
    if (!result.ok) return reply.code(CREATE_STATUS[result.code]).send({ error: result.reason, code: result.code });
    return reply.code(result.created ? 201 : 200).send(result.view);
  });

  app.get("/api/fabric/projects/:id", async (req: FastifyRequest, reply: FastifyReply) => {
    if (!service) return reply.code(501).send({ error: "Fabric ist auf diesem Hub nicht eingerichtet." });
    const { id } = req.params as { id: string };
    const view = service.view(id);
    if (!view) return reply.code(404).send({ error: "Fabric-Projekt unbekannt." });
    return view;
  });

  // T96.14 S6m: Messspur-Rollup (Zeit, Versuche, Kosten/Tokens nur wo gemeldet — sonst null).
  app.get("/api/fabric/projects/:id/metrics", async (req: FastifyRequest, reply: FastifyReply) => {
    if (!service?.metrics) return reply.code(501).send({ error: "Fabric ist auf diesem Hub nicht eingerichtet." });
    const { id } = req.params as { id: string };
    const metrics = service.metrics(id);
    if (!metrics) return reply.code(404).send({ error: "Fabric-Projekt unbekannt." });
    return { projectId: id, ...metrics };
  });

  app.post("/api/fabric/projects/:id/stop", async (req: FastifyRequest, reply: FastifyReply) => {
    if (!service) return reply.code(501).send({ error: "Fabric ist auf diesem Hub nicht eingerichtet." });
    const { id } = req.params as { id: string };
    const at = new Date().toISOString();
    const result = service.stop(id, at);
    if (!result.ok) return reply.code(result.code === "not_found" ? 404 : 409).send({ error: result.reason });
    return result.view;
  });

  app.post("/api/fabric/projects/:id/resume", async (req: FastifyRequest, reply: FastifyReply) => {
    if (!service) return reply.code(501).send({ error: "Fabric ist auf diesem Hub nicht eingerichtet." });
    const { id } = req.params as { id: string };
    const at = new Date().toISOString();
    const result = service.resume(id, at);
    if (!result.ok) return reply.code(result.code === "not_found" ? 404 : 409).send({ error: result.reason });
    return result.view;
  });

  app.post("/api/fabric/projects/:id/cancel", async (req: FastifyRequest, reply: FastifyReply) => {
    if (!service) return reply.code(501).send({ error: "Fabric ist auf diesem Hub nicht eingerichtet." });
    const { id } = req.params as { id: string };
    const at = new Date().toISOString();
    const result = service.cancel(id, at);
    if (!result.ok) return reply.code(result.code === "not_found" ? 404 : 409).send({ error: result.reason });
    return result.view;
  });
}
