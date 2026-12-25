import type { FastifyInstance } from "fastify";
import type { DesktopAppsApi } from "../application/ports.ts";

/**
 * EPIC-P125 (ADR-0167): die Einträge des Starters lesen und starten. Alle Wege sind Menschenfläche:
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

  // T125.5: Das Symbol kommt als Datei vom Hub, nie als fremde Adresse. `sandbox` gilt für alle Arten —
  // ein Bild braucht nichts, und ein direkt aufgerufenes SVG führt so kein Skript aus.
  app.get<{ Params: { id: string } }>("/api/apps/desktop/:id/icon", async (req, reply) => {
    const icon = await deps.apps.icon(req.params.id);
    if (icon === null) return reply.code(404).send({ error: "kein Symbol für diesen Eintrag" });
    return reply
      .header("content-type", icon.mime)
      .header("cache-control", "private, max-age=3600")
      .header("x-content-type-options", "nosniff")
      .header("content-security-policy", "sandbox; default-src 'none'")
      .send(Buffer.from(icon.data));
  });
}
