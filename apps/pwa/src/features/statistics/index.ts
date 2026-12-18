import type { Http } from "../../shared/session/http.ts";
import { resetStatistics, wireStatistics, type StatisticsFrame } from "./application/frame.ts";
import { createStatisticsApi } from "./infrastructure/api.ts";
import { downloadText, statisticsStore } from "./infrastructure/browser.ts";
import { StatisticsPage } from "./presentation/StatisticsPage.tsx";

/** D4: genau ein Parameter, alle Felder Pflicht. */
export interface StatisticsFeatureDeps {
  http: Http;
  hashes: StatisticsFrame["hashes"];
  evaluationTab: StatisticsFrame["evaluationTab"];
}

export interface StatisticsFeature {
  StatisticsPage: typeof StatisticsPage;
}

export function createStatisticsFeature(deps: StatisticsFeatureDeps): StatisticsFeature {
  resetStatistics();
  wireStatistics({ api: createStatisticsApi(deps.http), store: statisticsStore, download: downloadText, hashes: deps.hashes, evaluationTab: deps.evaluationTab });
  return { StatisticsPage };
}
