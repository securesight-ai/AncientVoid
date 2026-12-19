import type { Http } from "../../shared/session/http.ts";
import { h, type ComponentChildren, type VNode } from "preact";
import type { StatisticsFrame } from "./application/frame.ts";
import { StatisticsFrameContext } from "./application/frame-context.ts";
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
  /** Setzt den Frame dieser App-Instanz für alle Komponenten des Moduls darunter. */
  Provider: (props: { children?: ComponentChildren }) => VNode;
  frame: StatisticsFrame;
}

export function createStatisticsFeature(deps: StatisticsFeatureDeps): StatisticsFeature {
  const frame: StatisticsFrame = { api: createStatisticsApi(deps.http), store: statisticsStore, download: downloadText, hashes: deps.hashes, evaluationTab: deps.evaluationTab };
  const Provider = ({ children }: { children?: ComponentChildren }) => h(StatisticsFrameContext.Provider, { value: frame }, children) as VNode;
  return { StatisticsPage, Provider, frame };
}
