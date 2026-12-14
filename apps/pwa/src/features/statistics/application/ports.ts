import type {
  AiMetricsReport,
  HostMetricRange,
  HostMetricsDetail,
  HostMetricsHistory,
  HostMetricsReport,
  InferenceAskResult,
  InferenceModelStatus,
  InferenceSnapshot,
  InferenceSourceList,
  StatisticsReport,
} from "@ancientvoid/contracts";

interface StatisticsQuery {
  project?: string;
  host?: string;
  harness?: string;
  since?: string;
  until?: string;
}

export interface StatisticsApi {
  statistics(query?: StatisticsQuery): Promise<StatisticsReport>;
  aimetrics(): Promise<AiMetricsReport>;
  hostMetrics(): Promise<HostMetricsReport>;
  hostMetricsDetail(id: string): Promise<HostMetricsDetail>;
  hostMetricsHistory(id: string, range: HostMetricRange, key?: string): Promise<HostMetricsHistory>;
  inferenceSources(): Promise<InferenceSourceList>;
  inferenceSnapshot(id: string, windowHours?: number): Promise<InferenceSnapshot>;
  inferenceModelStatus(): Promise<InferenceModelStatus>;
  inferenceAsk(text: string): Promise<InferenceAskResult>;
}

/** Was die Seite im Browser behält — Ablage ist Komfort, nie Pflicht (K10). */
export interface StatisticsStore {
  read(key: string): string | null;
  write(key: string, value: string): void;
}
