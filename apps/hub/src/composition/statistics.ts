/**
 * EPIC-P106 T106.47: verdrahtet `statistics`.
 * Statistik-Rollup — hält die Fakten-Caches frisch und
 * liest sie für die Statistik-Seite (Journal bleibt Wahrheit, K7).
 */
import { type HubDatabase } from "@ancientvoid/core";
import type { SessionsService as SessionManager } from "../features/sessions/application/sessions-service.ts";
import { StatisticsService } from "../features/statistics/presentation/statistics.service.ts";
import type { HubSwarm } from "../features/statistics/presentation/hub-swarm.ts";
import { wireRuns } from "./runs.ts";
import { createStatisticsFeature } from "../features/statistics/index.ts";

export function wireStatistics(
  db: HubDatabase,
  sessions: SessionManager,
  swarm: HubSwarm | undefined,
): StatisticsService {
  const runs = wireRuns(db);
  const features = createStatisticsFeature({ db, deriveTurns: runs.deriveTurnMetrics });
  return new StatisticsService(sessions, swarm, features);
}
