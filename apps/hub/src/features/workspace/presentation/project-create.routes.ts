import type { FastifyInstance } from "fastify";
import type { WorkspaceProjectsApi } from "../application/api.ts";
import type { WorkspaceRouteDeps } from "./route-deps.ts";

/** T-PJ1: POST /api/projects — create a project (git init) in the first projectRoot. */
export function registerProjectCreateRoute(app: FastifyInstance, ctx: WorkspaceRouteDeps, projects: Pick<WorkspaceProjectsApi, "createProject">): void {
  const { projectRoots } = ctx;

  app.post("/api/projects", async (req, reply) => {
    const name = typeof (req.body as { name?: unknown })?.name === "string" ? (req.body as { name: string }).name.trim() : "";
    if (!name) return reply.code(400).send({ error: "name (string) erforderlich" });
    try {
      const result = await projects.createProject(projectRoots, name);
      return { ok: true, created: result.created, project: result.project };
    } catch (err) {
      return reply.code(422).send({ error: err instanceof Error ? err.message : String(err) });
    }
  });
}
