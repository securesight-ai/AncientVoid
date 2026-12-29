import type { FastifyInstance } from "fastify";
import type { ChatFeature } from "../application/api.ts";

/**
 * Chat-Fassade WP1 — die einzige Chat-Route des Hub.
 *
 * `GET /api/chat/profile` fällt unter die bestehende Lese-Operation `read` (Policy), ist
 * also für jedes menschliche Gerät und für gepaarte Hubs erreichbar, für Agenten aber eine
 * Lese-Antwort ohne Wirkung. Es gibt keine Chat-Schreibroute: Anlegen, Senden und Stopp
 * bleiben die bestehenden Session-Routen.
 */
export interface ChatRouteDeps {
  chat: ChatFeature;
}

export function registerChatRoutes(app: FastifyInstance, { chat }: ChatRouteDeps): void {
  app.get("/api/chat/profile", async () => chat.profile());
  app.get("/api/chat/startups", async () => chat.startups());
  // Gemessene Verdichtungsläufe — eine Lese-Antwort wie das Profil, keine Wirkung.
  app.get("/api/chat/compactions", async () => chat.compactions());
}
