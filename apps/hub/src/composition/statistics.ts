/**
 * EPIC-P106 T106.47: verdrahtet `statistics`.
 * Statistik-Rollup — hält die Fakten-Caches frisch und
 * liest sie für die Statistik-Seite (Journal bleibt Wahrheit, K7).
 */
import { type HubDatabase } from "./db.ts";
import type { SessionsApi as SessionManager } from "../features/sessions/application/api.ts";
import { StatisticsService } from "../features/statistics/application/statistics-report.ts";
import type { HubSwarm } from "../features/statistics/application/ports.ts";
import { wireRuns } from "./runs.ts";
import { systemClock } from "../features/sessions/application/system-clock.ts";
import { createStatisticsFeature } from "../features/statistics/index.ts";

export function wireStatistics(
  db: HubDatabase,
  sessions: SessionManager,
  swarm: HubSwarm | undefined,
): StatisticsService {
  const runs = wireRuns(db);
  const features = createStatisticsFeature({ db, deriveTurns: runs.deriveTurnMetrics });
  return new StatisticsService(sessions, swarm, features, systemClock);
}
