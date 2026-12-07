import type { AiMetricsReport } from "@ancientvoid/contracts";

/** Die Peers dieses Hubs für den Merge in GET /api/aimetrics (Implementierung: fleet). */
export interface AiMetricsPeers {
  peers(): readonly { hostId: string; url: string; token: string }[];
}

/** Holt den Report eines Peers; Fehler kommen als `{ error }`, nie als Ausnahme. */
export type PeerReportFetcher = (url: string, token: string) => Promise<AiMetricsReport | { error: string }>;
