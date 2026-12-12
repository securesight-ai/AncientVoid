/**
 * EPIC-P112 T112.37 — öffentliche Tür von aimetrics (D4 / N9).
 * Ordnername `aimetrics` → Fabrik `createAimetricsFeature` (check:architektur).
 * Sampler, Peers und Peer-Abruf kommen aus der Composition.
 * EPIC-P112 T112.58: Deps-Felder in der Fabrik gelesen (N10/D4b).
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
  const sampler = deps.sampler;
  const mergePeers = deps.mergePeers;
  const peers = deps.peers;
  const fetchPeerReport = deps.fetchPeerReport;
  const selfLabel = deps.selfLabel;
  const now = deps.now;
  const report = () =>
    aiMetricsReport({ sampler, mergePeers, peers, fetchPeerReport, selfLabel, now });
  return {
    registerRoutes(app) {
      registerAiMetricsRoutes(app, report);
    },
  };
}
