import type { AiMetricsReport, HostMetricsDetail, HostMetricsHistory, HostMetricsReport, InferenceAskResult, InferenceModelStatus, InferenceSnapshot, InferenceSourceList, StatisticsReport } from "@ancientvoid/contracts";
import type { Http } from "../../../shared/session/http.ts";
import type { StatisticsApi } from "../application/ports.ts";

/** T112.99 aus shared/api.ts: Statistik, Hosts, Metriken, Inferenz — immer der eigene Hub. */
export const createStatisticsApi = ({ api }: Http): StatisticsApi => ({
  statistics: (query = {}) => {
    const qs = Object.entries(query).filter(([, v]) => v !== undefined).map(([k, v]) => `${k}=${encodeURIComponent(v as string)}`).join("&");
    return api<StatisticsReport>(`/api/statistics${qs ? `?${qs}` : ""}`);
  },
  aimetrics: () => api<AiMetricsReport>("/api/aimetrics"),
  hostMetrics: () => api<HostMetricsReport>("/api/hostmetrics"),
  hostMetricsDetail: (id) => api<HostMetricsDetail>(`/api/hostmetrics/host?id=${encodeURIComponent(id)}`),
  hostMetricsHistory: (id, range, key) => api<HostMetricsHistory>(`/api/hostmetrics/history?id=${encodeURIComponent(id)}&range=${range}${key ? `&key=${encodeURIComponent(key)}` : ""}`),
  inferenceSources: () => api<InferenceSourceList>("/api/inference/sources"),
  inferenceSnapshot: (id, windowHours) => api<InferenceSnapshot>(`/api/inference/snapshot?id=${encodeURIComponent(id)}${windowHours ? `&fenster=${windowHours}` : ""}`),
  inferenceModelStatus: () => api<InferenceModelStatus>("/api/settings/inference"),
  inferenceAsk: (text) => api<InferenceAskResult>("/api/inference/ask", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text }) }),
});
