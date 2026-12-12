/**
 * EPIC-P112 T112.37 — öffentliche Tür von aimetrics (D4 / N9).
 * Ordnername `aimetrics` → Fabrik `createAimetricsFeature` (check:architektur).
 * Sampler, Peers und Peer-Abruf kommen aus der Composition.
 */
import type { FastifyInstance } from "fastify";
import type { AiMetricsPeers, PeerReportFetcher } from "./application/ports.ts";
import { aiMetricsReport } from "./application/report.ts";
import type { AiMetricsSampler } from "./application/sampler.ts";
import { registerAiMetricsRoutes } from "./presentation/aimetrics.routes.ts";

export interface AimetricsDeps {
  sampler: AiMetricsSampler | null;
  mergePeers: boolean;
  peers: AiMetricsPeers;
  fetchPeerReport: PeerReportFetcher;
  selfLabel: string;
  now(): Date;
}

export interface AimetricsFeature {
  registerRoutes(app: FastifyInstance): void;
}

/** D4: genau ein Parameter. */
export function createAimetricsFeature(deps: AimetricsDeps): AimetricsFeature {
  const report = () => aiMetricsReport(deps);
  return {
    registerRoutes(app) {
      registerAiMetricsRoutes(app, report);
    },
  };
}

