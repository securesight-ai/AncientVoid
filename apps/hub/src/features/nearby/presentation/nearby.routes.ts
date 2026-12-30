import type { FastifyInstance } from "fastify";
import { NearbyRequest } from "@ancientvoid/contracts";
import type { Nearby } from "../application/nearby.ts";

export interface NearbyRouteDeps {
  /** null: auf diesem Hub nicht verdrahtet. */
  nearby: Pick<Nearby, "search"> | null;
  sessionExists: (sessionId: string) => boolean;
  /** Aufruf von hubctl auf diesem Rechner; er steht im Text für den Agenten. */
  command: string;
}

/** Orte in der Nähe (ADR-0193). POST, weil der Zugang der Session nur meldende Wege kennt; geändert wird nichts. */
export function registerNearbyRoutes(app: FastifyInstance, deps: NearbyRouteDeps): void {
  const { nearby } = deps;
  app.post<{ Params: { id: string } }>("/api/sessions/:id/nearby", async (req, reply) => {
    const parsed = NearbyRequest.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "what: 1 to 8 words or names, radiusM between 100 and 25000" });
    if (!nearby) return reply.code(501).send({ error: "nearby search is not wired on this hub" });
    if (!deps.sessionExists(req.params.id)) return reply.code(404).send({ error: "unknown session" });
    return nearby.search(req.params.id, parsed.data, deps.command);
  });
}
