import type { FastifyInstance } from "fastify";
import { FLEET_PROTOCOL_VERSION } from "@ancientvoid/contracts";
import type { FleetHello, HubHealthReport, HubHealthSessions, HubMetrics } from "@ancientvoid/contracts";
import type { SystemIo } from "../application/ports.ts";
import { deploymentIdentity } from "./deployment.ts";


/**
 * Health, readiness, metrics and the fleet hello (ADR-0010, ADR-0017).
 * T106.67: schmales Deps-Interface statt RouteContext (P112 N5).
 * EPIC-P112 T112.36: Deployment über SystemIo (Feature-Tür setzt Defaults).
 */
export interface SystemRouteDeps {
  /** Datei-/Prozess-I/O dieser Instanz — die Composition reicht `createNodeSystemIo()` durch. */
  io: SystemIo;
  hostId: string;
  /** Version dieses Hubs (EPIC-P116 T116.2: eine Quelle, aus package.json in der Composition gelesen). */
  hubVersion: string;
  hostLabel: string | undefined;
  startedAt: number;
  pwaDir: string | undefined;
  sessions: {
    list(): unknown[];
    sessionCounts(): HubHealthSessions;
  };
  registry: {
    list(): Array<{ id: string; module: string; adapter: { version: string }; capabilities: unknown }>;
  };
  store: { probe(): Promise<void> } | undefined;
  metrics: HubMetrics | undefined;
  collectHealth: ((input: {
    startedAt: number;
    sessions: SystemRouteDeps["sessions"];
    registry: SystemRouteDeps["registry"];
    store?: { probe(): Promise<void> };
  }) => Promise<HubHealthReport>) | undefined;
}

export function registerSystemRoutes(app: FastifyInstance, deps: SystemRouteDeps): void {
  const { sessions, hostId, hostLabel, startedAt, collectHealth } = deps;
  const deployment = deploymentIdentity(deps.io.defaultRepoRoot(), deps.pwaDir, deps.io);

  app.get("/api/fleet/hello", async (): Promise<FleetHello> => ({
    hostId,
    ...(hostLabel ? { label: hostLabel } : {}),
    protocolVersion: FLEET_PROTOCOL_VERSION,
    hubVersion: deps.hubVersion,
    serverTime: new Date().toISOString(),
  }));

  if (!collectHealth) throw new Error("registerSystemRoutes: deps.collectHealth fehlt — observability wird über die Composition verdrahtet (T106.9).");

  app.get("/api/health", async () =>
    ({ ...await collectHealth({
      startedAt,
      sessions,
      registry: deps.registry,
      ...(deps.store ? { store: deps.store } : {}),
    }), deployment: deployment() }),
  );

  app.get("/api/ready", async (_req, reply) => {
    const report = await collectHealth({
      startedAt,
      sessions,
      registry: deps.registry,
      ...(deps.store ? { store: deps.store } : {}),
    });
    const body = { ...report, deployment: deployment() };
    if (!report.ok) return reply.code(503).send(body);
    return body;
  });

  app.get("/api/metrics", async () => {
    const snapshot = deps.metrics?.snapshot() ?? { ts: new Date().toISOString(), counters: {}, gauges: {} };
    const counts = sessions.sessionCounts();
    return {
      ...snapshot,
      gauges: {
        ...snapshot.gauges,
        sessions_live: counts.live,
        sessions_total: counts.total,
      },
    };
  });
}
