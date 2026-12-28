/**
 * EPIC-P106 T106.32 — hostmetrics-Feature (ADR-0117, ADR-0146): D4, genau ein Parameter,
 * Felder Pflicht. Service, Peers und Peer-Abruf kommen aus der Composition.
 * EPIC-P112 T112.57: N9-Tür `createHostmetricsFeature`.
 * EPIC-P112 T112.58: Deps-Felder in der Fabrik gelesen (N10/D4b).
 */
import type { FastifyInstance } from "fastify";
import type { HostMetricsPeers, PeerFetcher } from "./application/ports.ts";
import { createHostMetricsReader, type HostMetricsReader } from "./application/reader.ts";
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
  /** Lese-Seite mit Peers (EPIC-P110: die Netz-Seite liest darüber Platten und Swap der gekoppelten Hubs). */
  reader: HostMetricsReader;
}

/** D4: genau ein Parameter. Name = N9 `createHostmetricsFeature` (Feature-Ordner). */
export function createHostmetricsFeature(deps: HostMetricsDeps): HostMetricsFeature {
  const service = deps.service;
  const peers = deps.peers;
  const mergePeers = deps.mergePeers;
  const fetchPeer = deps.fetchPeer;
  const now = deps.now;
  const reader = createHostMetricsReader({ service, peers, mergePeers, fetchPeer, now });
  return {
    registerRoutes(app) {
      registerHostMetricsRoutes(app, reader);
    },
    reader,
  };
}
