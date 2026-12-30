import type { FastifyInstance } from "fastify";
import type { SttUseCases } from "../application/api.ts";

const NONE = { error: "Dieser Hub kann keine eigene Spracherkennung einrichten." };

/** Eigene Spracherkennung einrichten und wieder entfernen (ADR-0195). Der Download läuft im Hub weiter, auch wenn die App zugeht. */
export function registerSttEngineRoutes(app: FastifyInstance, { engine, other }: SttUseCases): void {
  app.get("/api/stt/engine", async (_req, reply) => (engine ? engine.status(other) : reply.code(501).send(NONE)));

  app.post("/api/stt/engine/install", async (_req, reply) => {
    if (!engine) return reply.code(501).send(NONE);
    engine.install();
    return reply.code(202).send(engine.status(other));
  });

  app.post("/api/stt/engine/cancel", async (_req, reply) => {
    if (!engine) return reply.code(501).send(NONE);
    engine.cancel();
    return engine.status(other);
  });

  app.delete("/api/stt/engine", async (_req, reply) => {
    if (!engine) return reply.code(501).send(NONE);
    await engine.remove();
    return engine.status(other);
  });
}
