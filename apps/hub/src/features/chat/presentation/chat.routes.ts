import type { FastifyInstance, FastifyRequest } from "fastify";
import type { ChatFeature } from "../application/api.ts";
import type { ChatEngines } from "../application/engines.ts";

/**
 * Chat-Fassade WP1 — die Chat-Routen des Hub.
 *
 * `GET /api/chat/profile` fällt unter die bestehende Lese-Operation `read` (Policy), ist
 * also für jedes menschliche Gerät und für gepaarte Hubs erreichbar, für Agenten aber eine
 * Lese-Antwort ohne Wirkung. Anlegen, Senden und Stopp bleiben die bestehenden Session-Routen;
 * die einzige Chat-Route mit Wirkung startet ein lokales Modell (ADR-0199, Policy `engine.start`: nur der Mensch).
 */
export interface ChatRouteDeps {
  chat: ChatFeature;
}

export interface ChatEngineRouteDeps {
  engines: ChatEngines;
  callerLabel(req: FastifyRequest): string | null;
}

export function registerChatRoutes(app: FastifyInstance, { chat }: ChatRouteDeps): void {
  app.get("/api/chat/profile", async () => chat.profile());
  app.get("/api/chat/startups", async () => chat.startups());
  // Gemessene Verdichtungsläufe — eine Lese-Antwort wie das Profil, keine Wirkung.
  app.get("/api/chat/compactions", async () => chat.compactions());
}

export function registerChatEngineRoutes(app: FastifyInstance, { engines, callerLabel }: ChatEngineRouteDeps): void {
  app.get("/api/chat/engines", async () => engines.view());
  app.post<{ Params: { id: string } }>("/api/chat/engines/:id/start", async (req, reply) => {
    const started = await engines.start(req.params.id, callerLabel(req) ?? "lokal");
    if (!started.ok) return reply.code(started.status).send({ error: started.detail });
    return reply.code(202).send({ ok: true });
  });
}
