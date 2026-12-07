/**
 * EPIC-P106 T106.47: verdrahtet `statistics`.
 * Statistik-Rollup — hält die Fakten-Caches frisch und
 * liest sie für die Statistik-Seite (Journal bleibt Wahrheit, K7).
 */
import { type HubDatabase, type SessionManager } from "@ancientvoid/core";
import { StatisticsService } from "../features/statistics/presentation/statistics.service.ts";
import type { HubSwarm } from "../features/statistics/presentation/hub-swarm.ts";
import { wireRuns } from "./runs.ts";

export function wireStatistics(
  db: HubDatabase,
  sessions: SessionManager,
  swarm: HubSwarm | undefined,
): StatisticsService {
  return new StatisticsService(db, sessions, swarm, wireRuns(db).deriveTurnMetrics);
}
