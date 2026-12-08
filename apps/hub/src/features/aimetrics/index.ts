/**
 * EPIC-P106 T106.22 — aimetrics-Feature (ADR-0078, ADR-0146): D4, genau ein Parameter,
 * Felder Pflicht. Sampler, Peers und Peer-Abruf kommen aus der Composition.
 */
import type { FastifyInstance } from "fastify";
import type { AiMetricsPeers, PeerReportFetcher } from "./application/ports.ts";
import { aiMetricsReport } from "./application/report.ts";
import type { AiMetricsSampler } from "./application/sampler.ts";
import { registerAiMetricsRoutes } from "./presentation/aimetrics.routes.ts";

export interface AiMetricsDeps {
  sampler: AiMetricsSampler | null;
  mergePeers: boolean;
  peers: AiMetricsPeers;
  fetchPeerReport: PeerReportFetcher;
  selfLabel: string;
  now(): Date;
}

export interface AiMetricsFeature {
  registerRoutes(app: FastifyInstance): void;
}

/** D4: genau ein Parameter. */
export function createAiMetricsFeature(deps: AiMetricsDeps): AiMetricsFeature {
  const report = () => aiMetricsReport(deps);
  return {
    registerRoutes(app) {
      registerAiMetricsRoutes(app, report);
    },
  };
}

