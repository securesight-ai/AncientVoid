import type { FastifyInstance } from "fastify";
import type { DiscoveredSession, DiscoverySource } from "@ancientvoid/contracts";

/** Sessions-Fläche, wie die Discovery-Routen sie brauchen (T106.67, features-isoliert). */
export interface DiscoverySessionsPort {
  discover(
    sources?: readonly DiscoverySource[],
    cursor?: number,
    limit?: number,
    query?: { q?: string; adapter?: string },
  ): Promise<{ items: DiscoveredSession[]; nextCursor: number | null }>;
}

/** Ports der Discovery-Routen. */
export interface DiscoveryRouteDeps {
  sessions: DiscoverySessionsPort;
  discoverySources: DiscoverySource[] | undefined;
}

/** Sessions this hub did not start (ADR-0011, ADR-0012). */
export function registerDiscoveryRoutes(app: FastifyInstance, { sessions, discoverySources }: DiscoveryRouteDeps): void {
  app.get("/api/discovery", async (req) => {
    const q = req.query as { cursor?: string; limit?: string; q?: string; adapter?: string };
    const cursor = Number(q.cursor ?? 0);
    const limit = Number(q.limit ?? 50);
    return sessions.discover(discoverySources ?? [], Number.isFinite(cursor) ? cursor : 0, Number.isFinite(limit) ? limit : 50, {
      ...(q.q ? { q: q.q.slice(0, 200) } : {}),
      ...(q.adapter ? { adapter: q.adapter } : {}),
    });
  });
}
