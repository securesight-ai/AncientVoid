import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { SwarmStart, type SecretHoldReport } from "@ancientvoid/contracts";
import { SwarmError } from "../application/coordinator.ts";
import type { HubSwarm } from "../application/api.ts";
import { allowsSecrets, sendHold } from "./secret-hold.ts";
import type { SwarmSessionsPort } from "../application/ports.ts";

/**
 * EPIC-P40 (ADR-0064), EPIC-P60 (ADR-0077), EPIC-P83 (ADR-0123): Swarm-Routen. Policy
 * (composition/policy.ts) mappt Schreiben auf `swarm.manage` (Mensch) und Lesen
 * auf `swarm.read` — Agenten dürfen zuschauen, aber keine Swarms steuern
 * (AC-P40-3/4). Der Session-Port verdrahtet den echten SessionManager;
 * Blobs liegen im EventStore (K5/K7). `/api/teams` existiert bis zur neuen
 * Team-Bedeutung nicht (404, kein stiller Alias, ADR-0123 §5).
 *
 * T106.67: schmales Deps-Interface statt RouteContext (P112 N5).
 * T112.41: Composition liefert HubSwarm (createSwarmFeature); kein Routen-Fallback.
 */
export interface SwarmRouteDeps {
  sessions: SwarmSessionsPort & {
    secretHold(body: unknown): SecretHoldReport | null;
  };
  dataDir: string | undefined;
  swarm: HubSwarm | undefined;
}

export function registerSwarmRoutes(app: FastifyInstance, deps: SwarmRouteDeps): void {
  const { sessions } = deps;

  if (!deps.swarm) {
    app.log.warn("swarm not wired — /api/swarms answers 501 until composition calls wireSwarm");
    app.all("/api/swarms", async (_req, reply) => reply.code(501).send({ error: "Swarm nicht verdrahtet." }));
    app.all("/api/swarms/*", async (_req, reply) => reply.code(501).send({ error: "Swarm nicht verdrahtet." }));
    return;
  }
  const runtime = deps.swarm;
  const { store, coordinator } = runtime;
  void runtime.ready.catch(err => app.log.error({ err }, "swarm recovery failed"));
  app.addHook("onReady", async () => { await runtime.ready; });
  app.addHook("onClose", async () => coordinator.stopLoop());

  const fail = (reply: FastifyReply, err: unknown): FastifyReply => {
    if (err instanceof SwarmError) {
      const status = err.code === "not_found" ? 404 : err.code === "stale_delivery" || err.code === "gate_closed" ? 409 : 422;
      return reply.code(status).send({ error: err.message, code: err.code });
    }
    return reply.code(500).send({ error: err instanceof Error ? err.message : "Swarm-Fehler" });
  };

  app.get("/api/swarms", async () => store.list());

  app.post("/api/swarms", async (req: FastifyRequest, reply: FastifyReply) => {
    const body = SwarmStart.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: "Swarm-Start ungültig", issues: body.error.issues.slice(0, 5) });
    // Adapter-Rahmen und Tiefe 1 erzwingt validatePlan im Coordinator; Loop-Adapter
    // zusätzlich hier abweisen (ADR-0064 §1: keine zweite Steuerungsebene über Swarms).
    if (body.data.frame.adapters.some((a) => a.startsWith("loop:"))) {
      return reply.code(422).send({ error: "Loop-Adapter sind als Swarm-Worker nicht freigegeben.", code: "adapter_not_allowed" });
    }
    const held = allowsSecrets(req) ? null : sessions.secretHold(req.body);
    if (held) return sendHold(reply, held);
    try {
      const swarm = await coordinator.start(body.data, req.policy?.actor ?? "human");
      return reply.code(201).send(swarm);
    } catch (err) {
      return fail(reply, err);
    }
  });

  app.get("/api/swarms/:id", async (req: FastifyRequest, reply: FastifyReply) => {
    const { id } = req.params as { id: string };
    const swarm = store.get(id);
    if (!swarm) return reply.code(404).send({ error: "Swarm unbekannt." });
    return swarm;
  });

  app.post("/api/swarms/:id/answer", async (req: FastifyRequest, reply: FastifyReply) => {
    const { id } = req.params as { id: string };
    const body = z.object({ gateId: z.string().min(1), label: z.string().min(1) }).safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: "gateId und label erforderlich." });
    const held = allowsSecrets(req) ? null : sessions.secretHold(req.body);
    if (held) return sendHold(reply, held);
    try {
      const swarm = await coordinator.answer(id, body.data.gateId, body.data.label, req.policy?.actor ?? "human");
      if (!swarm) return reply.code(404).send({ error: "Swarm unbekannt." });
      return swarm;
    } catch (err) {
      return fail(reply, err);
    }
  });

  app.post("/api/swarms/:id/cancel", async (req: FastifyRequest, reply: FastifyReply) => {
    const { id } = req.params as { id: string };
    const body = z.object({ reason: z.string().max(500).default("") }).safeParse(req.body ?? {});
    if (!body.success) return reply.code(400).send({ error: "reason ungültig." });
    const swarm = await coordinator.cancel(id, body.data.reason || "Über die Oberfläche gestoppt.", req.policy?.actor ?? "human");
    if (!swarm) return reply.code(404).send({ error: "Swarm unbekannt." });
    return swarm;
  });

  // Wie Sessions: archivieren räumt aus der Liste (stoppt einen aktiven Swarm), zurückholen geht.
  app.post("/api/swarms/:id/archive", async (req: FastifyRequest, reply: FastifyReply) => {
    const { id } = req.params as { id: string };
    const body = z.object({ archived: z.boolean() }).safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: "archived boolean required" });
    const swarm = await coordinator.archive(id, body.data.archived, req.policy?.actor ?? "human");
    if (!swarm) return reply.code(404).send({ error: "Swarm unbekannt." });
    return swarm;
  });

  // Endgültig löschen; 409, solange er läuft und nicht archiviert ist. Die PWA fragt vorher.
  app.delete("/api/swarms/:id", async (req: FastifyRequest, reply: FastifyReply) => {
    const { id } = req.params as { id: string };
    const ack = await coordinator.remove(id);
    if (!ack) return reply.code(404).send({ error: "Swarm unbekannt." });
    if (!ack.ok) return reply.code(409).send({ error: ack.detail });
    return reply.code(204).send();
  });
}
