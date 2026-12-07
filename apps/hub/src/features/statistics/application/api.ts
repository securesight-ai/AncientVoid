/**
 * Oeffentliche Formen des statistics-Features (EPIC-P106 T106.27).
 */
import type { RollupSource, StatisticsRollup } from "./rollup.ts";

export type { RollupSource, StatisticsFilter, StatisticsRollup } from "./rollup.ts";

export interface StatisticsApi {
  createRollup(source: RollupSource): StatisticsRollup;
}
