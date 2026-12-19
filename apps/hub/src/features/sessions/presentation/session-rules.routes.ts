import type { FastifyInstance } from "fastify";
import { SessionRulesUpdate, sessionRulesSettingsPath } from "@ancientvoid/contracts";
import type { SessionsRouteDeps } from "./route-deps.ts";

/** EPIC-P114: Regeltext lesen, Fortschrittsdatei je Projekt setzen (Policy: settings.manage). */
export function registerSessionRulesRoutes(app: FastifyInstance, { sessions }: Pick<SessionsRouteDeps, "sessions">): void {
  app.get(sessionRulesSettingsPath, async (_req, reply) => sessions.sessionRulesView() ?? reply.code(501).send({ error: "settings not configured" }));

  app.put(sessionRulesSettingsPath, async (req, reply) => {
    if (!sessions.sessionRulesView()) return reply.code(501).send({ error: "settings not configured" });
    const body = SessionRulesUpdate.safeParse(req.body);
    if (!body.success) {
      return reply.code(400).send({ error: "invalid session rules settings", issues: body.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`) });
    }
    sessions.setProgressProjects(body.data.projects);
    return sessions.sessionRulesView();
  });
}
