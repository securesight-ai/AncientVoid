import type { FastifyInstance } from "fastify";

type Method = "GET" | "POST" | "PUT" | "DELETE";

/**
 * T112.116: die Routen eines abgeschalteten Dienstes antworten 501 mit dem Grund — statt aus der
 * Route-Tabelle zu fehlen und als stilles 404 zu enden.
 */
export function registerUnavailableRoutes(app: FastifyInstance, service: string, routes: readonly (readonly [Method, string])[]): void {
  for (const [method, url] of routes) {
    app.route({ method, url, handler: async (_req, reply) => reply.code(501).send({ error: `${service} ist nicht eingerichtet` }) });
  }
}

export const UNAVAILABLE_ROUTES = {
  attachments: [["GET", "/api/attachments/:id"], ["GET", "/api/attachments/:id/content"], ["GET", "/api/attachments/:id/text"], ["POST", "/api/attachments/:id/extract"], ["GET", "/api/settings"], ["PUT", "/api/settings/gemini"]],
  localFiles: [["POST", "/api/local-files/bytes"]],
  chatEngines: [["GET", "/api/chat/engines"], ["POST", "/api/chat/engines/:id/start"]],
  desktop: [["POST", "/api/desktop/companion/state"], ["GET", "/api/desktop/companion/next"], ["POST", "/api/desktop/companion/actions/:id/result"], ["GET", "/api/desktop"], ["POST", "/api/desktop/actions"], ["GET", "/api/desktop/actions/:id"], ["POST", "/api/desktop/actions/:id/cancel"]],
  media: [["GET", "/api/media"], ["GET", "/api/media/jobs"], ["POST", "/api/media/jobs"], ["GET", "/api/media/jobs/:id"], ["GET", "/api/media/jobs/:id/result"], ["GET", "/api/media/jobs/:id/frames/:file"], ["POST", "/api/media/jobs/:id/cancel"], ["DELETE", "/api/media/jobs/:id"]],
  player: [["GET", "/api/player/tabs"], ["GET", "/api/player"], ["POST", "/api/player/call"], ["POST", "/api/player/paste"], ["POST", "/api/player/source"], ["GET", "/api/player/pastes"], ["GET", "/api/player/events"], ["GET", "/api/player/visstream"]],
  push: [["GET", "/api/push"], ["PUT", "/api/push/enabled"], ["POST", "/api/push/subscriptions"], ["DELETE", "/api/push/subscriptions"], ["POST", "/api/push/test"]],
  tts: [["GET", "/api/tts"], ["POST", "/api/tts"], ["GET", "/api/settings/tts"], ["PUT", "/api/settings/tts"]],
  netz: [["GET", "/api/netz/traum/pakete"], ["PUT", "/api/netz/traum/pakete"], ["GET", "/api/netz/state"], ["GET", "/api/netz/dienste"], ["GET", "/api/netz/datenorte"], ["GET", "/api/netz/traum"], ["GET", "/api/netz/traeume"], ["GET", "/api/netz/abzug"]],
} as const satisfies Record<string, readonly (readonly [Method, string])[]>;
