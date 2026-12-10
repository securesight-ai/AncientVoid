import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { FabricApi } from "../application/api.ts";

/**
 * EPIC-P96 T96.11 / AC-P96-11: Fabric-Projekt-DAG, Status, Budget, Evidence,
 * Blocker, Soft-Stop/Resume/Cancel. Capture-/Sync-Status ist Teil der View.
 * T106.55: Dienst kommt aus der Feature-Fabrik, nicht aus Route-Deps.
 */
export function registerFabricRoutes(app: FastifyInstance, service: FabricApi | null): void {
  app.get("/api/fabric/projects", async (_req, reply) => {
    if (!service) return reply.code(501).send({ error: "Fabric ist auf diesem Hub nicht eingerichtet." });
    return { projects: service.list() };
  });

  app.get("/api/fabric/projects/:id", async (req: FastifyRequest, reply: FastifyReply) => {
    if (!service) return reply.code(501).send({ error: "Fabric ist auf diesem Hub nicht eingerichtet." });
    const { id } = req.params as { id: string };
    const view = service.view(id);
    if (!view) return reply.code(404).send({ error: "Fabric-Projekt unbekannt." });
    return view;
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
