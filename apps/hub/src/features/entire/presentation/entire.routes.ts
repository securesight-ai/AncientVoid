import { resolve } from "node:path";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { createEntireFeature, defaultEntireIo, type EntireService } from "../index.ts";

/** Zielwahl aus workspace, gebunden in composition (P112 T112.10): Ordner oder `null`, wenn sie selbst geantwortet hat. */
type ProjectTarget = (req: FastifyRequest, reply: FastifyReply) => Promise<string | null>;

/**
 * ADR-0132: Entire neben der Git-Seite, nur lesend. „Nicht verbunden“ ist ein
 * Zustand (200 mit `ok: false`), kein Fehler — die Git-Seite bleibt nutzbar.
 * Zielwahl wie `/api/git-graph`.
 * T106.67: schmales Deps-Interface statt RouteContext (P112 N5).
 * T112.42: Service über createEntireFeature (EntireIo), kein Direkt-new mit node:*.
 */
export interface EntireRouteDeps {
  dataDir: string | undefined;
  projectTarget: ProjectTarget;
  /** Prozessumgebung der CLI-Aufrufe; gebunden in composition. */
  env: NodeJS.ProcessEnv;
}

export function registerEntireRoutes(
  app: FastifyInstance,
  { dataDir, projectTarget, env }: EntireRouteDeps,
): void {
  const service = dataDir
    ? createEntireFeature({
        root: resolve(dataDir, "entire-cwd"),
        log: (line) => app.log.warn(line),
        io: defaultEntireIo(),
        env,
      })
    : null;

  async function read(req: FastifyRequest, reply: FastifyReply, ask: (entire: EntireService, root: string) => Promise<unknown>): Promise<unknown> {
    if (!service) return reply.code(501).send({ error: "Entire braucht ein Datenverzeichnis" });
    const root = await projectTarget(req, reply);
    if (!root) return reply;
    try {
      return await ask(service, root);
    } catch (err) {
      if (err instanceof RangeError) return reply.code(400).send({ error: err.message });
      throw err;
    }
  }

  app.get("/api/entire/trails", (req, reply) => read(req, reply, (entire, root) => entire.trails(root)));

  app.get("/api/entire/timeline", (req, reply) => {
    const q = req.query as { trail?: string; branch?: string };
    return read(req, reply, (entire, root) => entire.timeline(root, Number(q.trail), q.branch ?? ""));
  });

  app.get("/api/entire/checkpoints/:id", (req, reply) => {
    const { id } = req.params as { id: string };
    return read(req, reply, (entire, root) => entire.checkpoint(root, id));
  });
}
