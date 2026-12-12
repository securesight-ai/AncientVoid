/**
 * EPIC-P106 T106.32 — hostmetrics-Feature (ADR-0117, ADR-0146): D4, genau ein Parameter,
 * Felder Pflicht. Service, Peers und Peer-Abruf kommen aus der Composition.
 */
import type { FastifyInstance } from "fastify";
import type { HostMetricsPeers, PeerFetcher } from "./application/ports.ts";
import { createHostMetricsReader } from "./application/reader.ts";
import type { HostMetricsService } from "./application/service.ts";
import { registerHostMetricsRoutes } from "./presentation/hostmetrics.routes.ts";

export interface HostMetricsDeps {
  service: HostMetricsService | null;
  peers: HostMetricsPeers;
  mergePeers: boolean;
  fetchPeer: PeerFetcher;
  now(): Date;
}

export interface HostMetricsFeature {
  registerRoutes(app: FastifyInstance): void;
}

/** D4: genau ein Parameter. Name = N9 `createHostmetricsFeature` (Feature-Ordner). */
export function createHostmetricsFeature(deps: HostMetricsDeps): HostMetricsFeature {
  const reader = createHostMetricsReader(deps);
  return {
    registerRoutes(app) {
      registerHostMetricsRoutes(app, reader);
    },
  };
}
