import type { FastifyInstance } from "fastify";
import { projectMemoryPath } from "@ancientvoid/contracts";
import { z } from "zod";
import type { ProjectMemoryView } from "@ancientvoid/contracts";

export interface ProjectMemoryRouteDeps {
  projectRoots: readonly string[];
  isProjectPathAllowed(project: string, roots: readonly string[]): Promise<boolean>;
}

/** EPIC-P132: nur lesen, nur Projekte unter den konfigurierten Wurzeln (PM132-4). */
export function registerProjectMemoryRoutes(app: FastifyInstance, deps: ProjectMemoryRouteDeps, read: (project: string) => Promise<ProjectMemoryView | null>): void {
  app.get(projectMemoryPath, async (req, reply) => {
    const q = z.object({ project: z.string().min(1) }).safeParse(req.query);
    if (!q.success) return reply.code(400).send({ error: "project query param required" });
    if (!(await deps.isProjectPathAllowed(q.data.project, deps.projectRoots))) {
      return reply.code(422).send({ error: "project path is outside the configured projectRoots" });
    }
    const view = await read(q.data.project);
    if (!view) return reply.code(503).send({ error: "learning places could not be determined" });
    return reply.header("cache-control", "no-store").send(view);
  });
}
