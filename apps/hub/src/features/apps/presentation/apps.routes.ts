import type { FastifyInstance } from "fastify";
import type { DesktopAppsApi } from "../application/ports.ts";

/**
 * EPIC-P125 (ADR-0167): die Einträge des Starters lesen und starten. Beide Wege sind Menschenfläche:
 * `operationOf` bildet sie auf `apps.read` und `apps.start` ab, Agenten-Tokens enden dort mit 403.
 */
export function registerDesktopAppsRoutes(app: FastifyInstance, deps: { apps: DesktopAppsApi }): void {
  app.get("/api/apps/desktop", async () => deps.apps.state());

  app.post<{ Params: { id: string } }>("/api/apps/desktop/:id/start", async (req, reply) => {
    const result = await deps.apps.start(req.params.id);
    req.log.info(
      { id: req.params.id, actor: req.policy?.actor ?? null, ok: result.ok, ...(result.ok ? {} : { reason: result.reason, detail: result.detail }) },
      "apps: Start am Rechner",
    );
    if (result.ok) return result;
    return reply.code(result.reason === "not-found" ? 404 : result.reason === "unavailable" ? 501 : 500).send(result);
  });
}
