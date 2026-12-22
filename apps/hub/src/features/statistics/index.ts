/** EPIC-P106 T106.27: oeffentliche Tuer des statistics-Features. */
import { StatisticsRollup } from "./application/rollup.ts";
import { createSqliteStatisticsStore } from "./infrastructure/sqlite-statistics-store.ts";
import type { StatisticsApi } from "./application/api.ts";
import type { RollupSource } from "./application/rollup.ts";
import type { StatsDb } from "./application/ports.ts";
import type { DeriveTurns } from "./application/session-facts.ts";

export type { StatisticsApi } from "./application/api.ts";

export interface StatisticsPorts {
  db: StatsDb;
  deriveTurns: DeriveTurns;
}

export function createStatisticsFeature(ports: StatisticsPorts): StatisticsApi {
  return {
    createRollup: (source: RollupSource) => new StatisticsRollup(createSqliteStatisticsStore(ports.db), source, ports.deriveTurns),
  };
}
